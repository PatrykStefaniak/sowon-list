package com.patryk.sowon_list.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.after;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;

import java.net.CookieManager;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import tools.jackson.databind.json.JsonMapper;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "server.forward-headers-strategy=framework")
class PasswordAccountsTests {
    private static final String PASSWORD = "a long example password";
    private static final String NEW_PASSWORD = "another long example password";
    private static final String RESET_REQUEST = "/api/auth/password-reset/request";
    private static final String RESET_CONFIRM = "/api/auth/password-reset/confirm";
    private static final String DELETE_ACCOUNT = "/api/users/me";
    private final String clientIp = "2001:db8::" + UUID.randomUUID().toString().substring(0, 4)
            + ":" + UUID.randomUUID().toString().substring(0, 4);
    private final String email = UUID.randomUUID() + "@example.test";

    @LocalServerPort
    private int port;
    @MockitoBean
    private JavaMailSender mail;
    @Autowired
    private JdbcClient jdbc;
    @Autowired
    private SessionRepository<?> sessions;
    @Autowired
    private JsonMapper json;

    @AfterEach
    void cleanUpFixtures() {
        jdbc.sql("DELETE FROM spring_session WHERE principal_name IN (SELECT id::text FROM users WHERE email = ?)")
                .param(email).update();
        jdbc.sql("DELETE FROM users WHERE email = ?").param(email).update();
        jdbc.sql("DELETE FROM games WHERE title = ?").param(email).update();
        jdbc.sql("DELETE FROM pending_signups WHERE email = ?").param(email).update();
        jdbc.sql("DELETE FROM auth_email_sends WHERE email = ?").param(email).update();
        jdbc.sql("DELETE FROM auth_email_flow_attempts WHERE email = ?").param(email).update();
        jdbc.sql("DELETE FROM auth_request_limits WHERE client_address = ?").param(clientIp).update();
    }

    @Test
    void confirmsOnAnotherDeviceThenSupportsLoginAndCurrentSessionLogout() throws Exception {
        var signupDevice = new Browser();
        var otherDevice = new Browser();

        assertThat(signupDevice.get("/api/auth/me").headers().firstValue("WWW-Authenticate")).isEmpty();
        assertThat(signupDevice.rawPost("/api/auth/register", credentials(email)).statusCode()).isEqualTo(403);
        assertThat(signupDevice.post("/api/auth/register", credentials(email.toUpperCase(Locale.ROOT)))
                .statusCode()).isEqualTo(202);
        String confirmation = mailedToken(1);
        assertThat(signupDevice.post("/api/auth/login", credentials(email)).statusCode()).isEqualTo(401);
        assertThat(otherDevice.get("/api/auth/me").statusCode()).isEqualTo(401);
        assertThat(otherDevice.post("/api/auth/verify-email", confirmation(confirmation, "wrong")).statusCode())
                .isEqualTo(401);

        var csrf = otherDevice.csrf();
        var anonymousSessionCookie = otherDevice.sessionCookie();
        assertThat(otherDevice.post("/api/auth/verify-email", confirmation(confirmation, PASSWORD), csrf).statusCode())
                .isEqualTo(201);
        assertThat(otherDevice.sessionCookie()).isNotEqualTo(anonymousSessionCookie);
        assertThat(otherDevice.get("/api/auth/me").body()).contains(email);
        assertThat(otherDevice.post("/api/auth/logout", "{}", csrf).statusCode()).isEqualTo(403);
        assertThat(signupDevice.post("/api/auth/verify-email", confirmation(confirmation, PASSWORD)).statusCode())
                .isEqualTo(401);
        assertThat(signupDevice.post("/api/auth/login", credentials(email)).statusCode()).isEqualTo(200);
        var logout = otherDevice.post("/api/auth/logout", "{}");
        assertThat(logout.statusCode()).isEqualTo(204);
        assertThat(logout.headers().allValues("Set-Cookie")).anyMatch(cookie ->
                cookie.startsWith("SESSION=") && cookie.contains("Max-Age=0"));
        assertThat(otherDevice.get("/api/auth/me").statusCode()).isEqualTo(401);
        assertThat(signupDevice.get("/api/auth/me").statusCode()).isEqualTo(200);
    }

    @Test
    void appliesOneResendCooldownAcrossConcurrentRequestsWithoutInvalidatingEarlierLinks() throws Exception {
        var browser = new Browser();
        assertThat(resendDelay(browser.post("/api/auth/register", credentials(email)))).isEqualTo(60);
        String originalToken = mailedToken(1);
        String payload = "{\"email\":\"%s\"}".formatted(email);
        assertThat(resendDelay(browser.post("/api/auth/verification/resend", payload))).isBetween(1, 60);
        verify(mail, after(150).times(1)).send(any(SimpleMailMessage.class));

        jdbc.sql("UPDATE auth_email_sends SET sent_at = now() - INTERVAL '2 minutes' WHERE email = ?")
                .param(email).update();
        jdbc.sql("UPDATE auth_email_flow_attempts SET attempted_at = now() - INTERVAL '2 minutes' WHERE email = ?")
                .param(email).update();
        var csrf = browser.csrf();
        var first = browser.postAsync("/api/auth/verification/resend", payload, csrf);
        var second = browser.postAsync("/api/auth/verification/resend", payload, csrf);
        assertThat(resendDelay(first.get(5, TimeUnit.SECONDS))).isBetween(295, 300);
        assertThat(resendDelay(second.get(5, TimeUnit.SECONDS))).isBetween(295, 300);
        String resentToken = mailedToken(2);
        assertThat(resentToken).isNotEqualTo(originalToken);
        assertThat(jdbc.sql("SELECT count(*) FROM auth_email_sends WHERE email = ?").param(email)
                .query(Integer.class).single()).isEqualTo(2);
        assertThat(browser.post("/api/auth/verify-email", confirmation(originalToken, PASSWORD)).statusCode())
                .isEqualTo(201);
        assertThat(browser.post("/api/auth/verify-email", confirmation(resentToken, PASSWORD)).statusCode())
                .isEqualTo(401);
    }

    @Test
    void rejectsExpiredSignupWithoutCreatingAnAccount() throws Exception {
        var browser = new Browser();
        assertThat(browser.post("/api/auth/register", credentials(email)).statusCode()).isEqualTo(202);
        String token = mailedToken(1);
        jdbc.sql("UPDATE pending_signups SET expires_at = now() - INTERVAL '1 second' WHERE email = ?")
                .param(email).update();

        assertThat(browser.post("/api/auth/verify-email", confirmation(token, PASSWORD)).statusCode()).isEqualTo(401);
        assertThat(jdbc.sql("SELECT count(*) FROM users WHERE email = ?").param(email)
                .query(Integer.class).single()).isZero();
    }

    @Test
    void recoversAPendingSignupWithoutSigningInOrKeepingTheOriginalPassword() throws Exception {
        var signupDevice = new Browser();
        var recoveryDevice = new Browser();
        assertThat(signupDevice.post("/api/auth/register", credentials(email)).statusCode()).isEqualTo(202);
        String confirmationToken = mailedToken(1);
        assertThat(resendDelay(recoveryDevice.post(RESET_REQUEST, emailPayload()))).isEqualTo(60);
        String resetToken = mailedToken(2);
        assertThat(recoveryDevice.post(RESET_CONFIRM, reset(confirmationToken)).statusCode()).isEqualTo(401);
        assertThat(recoveryDevice.post("/api/auth/verify-email", confirmation(resetToken, PASSWORD)).statusCode())
                .isEqualTo(401);

        assertThat(recoveryDevice.post(RESET_CONFIRM, reset(resetToken)).statusCode()).isEqualTo(204);
        assertThat(recoveryDevice.get("/api/auth/me").statusCode()).isEqualTo(401);
        assertThat(signupDevice.post("/api/auth/verify-email", confirmation(confirmationToken, PASSWORD)).statusCode())
                .isEqualTo(401);
        assertThat(recoveryDevice.post(RESET_CONFIRM, reset(resetToken)).statusCode()).isEqualTo(401);
        assertThat(recoveryDevice.post("/api/auth/login", credentials(email)).statusCode()).isEqualTo(401);
        assertThat(recoveryDevice.post("/api/auth/login", credentials(email, NEW_PASSWORD)).statusCode()).isEqualTo(200);
        verify(mail, timeout(5000).times(3)).send(any(SimpleMailMessage.class));
    }

    @Test
    void resetRevokesBothSessionsAndEveryUnexpiredLinkForTheAccount() throws Exception {
        var firstDevice = new Browser();
        var secondDevice = new Browser();
        assertThat(firstDevice.post("/api/auth/register", credentials(email)).statusCode()).isEqualTo(202);
        assertThat(firstDevice.post("/api/auth/verify-email", confirmation(mailedToken(1), PASSWORD)).statusCode())
                .isEqualTo(201);
        assertThat(secondDevice.post("/api/auth/login", credentials(email)).statusCode()).isEqualTo(200);
        assertThat(resendDelay(firstDevice.post(RESET_REQUEST, emailPayload()))).isEqualTo(60);
        String olderLink = mailedToken(2);
        jdbc.sql("UPDATE auth_email_sends SET sent_at = now() - INTERVAL '2 minutes' WHERE email = ?")
                .param(email).update();
        jdbc.sql("UPDATE auth_email_flow_attempts SET attempted_at = now() - INTERVAL '2 minutes' WHERE email = ?")
                .param(email).update();
        assertThat(resendDelay(firstDevice.post(RESET_REQUEST, emailPayload()))).isEqualTo(300);
        String newerLink = mailedToken(3);

        assertThat(firstDevice.post(RESET_CONFIRM, reset(olderLink)).statusCode()).isEqualTo(204);
        assertThat(firstDevice.get("/api/auth/me").statusCode()).isEqualTo(401);
        assertThat(secondDevice.get("/api/auth/me").statusCode()).isEqualTo(401);
        assertThat(secondDevice.post(RESET_CONFIRM, reset(newerLink)).statusCode()).isEqualTo(401);
        assertThat(secondDevice.post("/api/auth/login", credentials(email)).statusCode()).isEqualTo(401);
        assertThat(secondDevice.post("/api/auth/login", credentials(email, NEW_PASSWORD)).statusCode()).isEqualTo(200);
        verify(mail, timeout(5000).times(4)).send(any(SimpleMailMessage.class));
    }

    @Test
    void deletesTheAccountAndRevokesItsSessionsAndLinksWithoutDeletingSharedGames() throws Exception {
        var firstDevice = new Browser();
        var secondDevice = new Browser();
        assertThat(firstDevice.post("/api/auth/register", credentials(email)).statusCode()).isEqualTo(202);
        assertThat(firstDevice.post("/api/auth/verify-email", confirmation(mailedToken(1), PASSWORD)).statusCode())
                .isEqualTo(201);
        long userId = jdbc.sql("SELECT id FROM users WHERE email = ?").param(email).query(Long.class).single();
        String sessionId = jdbc.sql("SELECT session_id FROM spring_session WHERE principal_name = ?")
                .param(Long.toString(userId)).query(String.class).single();
        ageSignIn(sessions, sessionId);
        var staleDeletion = firstDevice.deleteAccount(firstDevice.csrf());
        assertThat(staleDeletion.statusCode()).isEqualTo(403);
        assertThat(json.readTree(staleDeletion.body()).get("code").asString()).isEqualTo("reauthentication_required");
        assertThat(firstDevice.post("/api/auth/login", credentials(email)).statusCode()).isEqualTo(200);
        assertThat(secondDevice.post("/api/auth/login", credentials(email)).statusCode()).isEqualTo(200);
        assertThat(secondDevice.post(RESET_REQUEST, emailPayload()).statusCode()).isEqualTo(202);
        String recoveryToken = mailedToken(2);
        long gameId = jdbc.sql("INSERT INTO games (title) VALUES (?) RETURNING id")
                .param(email).query(Long.class).single();
        jdbc.sql("INSERT INTO wishlist_items (user_id, game_id, region_code) VALUES (?, ?, 'ES')")
                .params(userId, gameId).update();

        assertThat(firstDevice.deleteAccount(null).statusCode()).isEqualTo(403);
        var deletion = firstDevice.deleteAccount(firstDevice.csrf());
        assertThat(deletion.statusCode()).isEqualTo(204);
        assertThat(deletion.headers().allValues("Set-Cookie")).anyMatch(cookie ->
                cookie.startsWith("SESSION=") && cookie.contains("Max-Age=0"));
        assertThat(jdbc.sql("SELECT count(*) FROM spring_session WHERE principal_name = ?")
                .param(Long.toString(userId)).query(Integer.class).single()).isZero();
        assertThat(jdbc.sql("SELECT count(*) FROM wishlist_items WHERE user_id = ?")
                .param(userId).query(Integer.class).single()).isZero();
        assertThat(jdbc.sql("SELECT count(*) FROM games WHERE id = ?")
                .param(gameId).query(Integer.class).single()).isEqualTo(1);
        assertThat(firstDevice.get("/api/auth/me").statusCode()).isEqualTo(401);
        assertThat(secondDevice.get("/api/auth/me").statusCode()).isEqualTo(401);
        assertThat(secondDevice.post(RESET_CONFIRM, reset(recoveryToken)).statusCode()).isEqualTo(401);
        assertThat(secondDevice.post("/api/auth/login", credentials(email)).statusCode()).isEqualTo(401);
    }

    private static <S extends Session> void ageSignIn(SessionRepository<S> sessions, String sessionId) {
        var session = sessions.findById(sessionId);
        String contextKey = HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY;
        SecurityContext previous = session.getAttribute(contextKey);
        var authentication = previous.getAuthentication();
        var aged = UsernamePasswordAuthenticationToken.authenticated(authentication.getPrincipal(), null,
                authentication.getAuthorities());
        aged.setDetails(Instant.now().minus(Duration.ofMinutes(6)));
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(aged);
        session.setAttribute(contextKey, context);
        sessions.save(session);
    }

    @Test
    void givesUnknownAddressesTheSameCountdownWithoutSendingMail() throws Exception {
        var browser = new Browser();
        var otherBrowser = new Browser();
        assertThat(resendDelay(browser.post(RESET_REQUEST, emailPayload()))).isEqualTo(60);
        assertThat(resendDelay(browser.post(RESET_REQUEST, emailPayload()))).isBetween(1, 60);
        assertThat(resendDelay(otherBrowser.post(RESET_REQUEST, emailPayload()))).isEqualTo(60);
        verify(mail, after(150).never()).send(any(SimpleMailMessage.class));
    }

    @Test
    void rejectsExpiredResetLinksAndDoesNotApplyPendingLinksToAnAccountCreatedLater() throws Exception {
        var browser = new Browser();
        assertThat(browser.post("/api/auth/register", credentials(email)).statusCode()).isEqualTo(202);
        String confirmationToken = mailedToken(1);
        assertThat(resendDelay(browser.post(RESET_REQUEST, emailPayload()))).isEqualTo(60);
        String expired = mailedToken(2);
        jdbc.sql("""
                UPDATE password_reset_tokens SET expires_at = now() - INTERVAL '1 second'
                WHERE signup_id IN (SELECT id FROM pending_signups WHERE email = ?)
                """).param(email).update();
        assertThat(browser.post(RESET_CONFIRM, reset(expired)).statusCode()).isEqualTo(401);

        assertThat(resendDelay(new Browser().post(RESET_REQUEST, emailPayload()))).isEqualTo(60);
        jdbc.sql("""
                UPDATE auth_email_sends SET sent_at = now() - INTERVAL '2 minutes'
                WHERE email = ? AND purpose = 'password_reset'
                """).param(email).update();
        assertThat(resendDelay(new Browser().post(RESET_REQUEST, emailPayload()))).isEqualTo(60);
        String stillFresh = mailedToken(3);
        assertThat(browser.post("/api/auth/verify-email", confirmation(confirmationToken, PASSWORD)).statusCode())
                .isEqualTo(201);
        var otherBrowser = new Browser();
        assertThat(otherBrowser.post(RESET_CONFIRM, reset(stillFresh)).statusCode()).isEqualTo(401);
        assertThat(otherBrowser.post("/api/auth/login", credentials(email)).statusCode()).isEqualTo(200);
    }

    private int resendDelay(HttpResponse<String> response) throws Exception {
        assertThat(response.statusCode()).isEqualTo(202);
        return json.readTree(response.body()).get("resendAfterSeconds").asInt();
    }

    private String mailedToken(int numberOfSends) {
        var messages = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail, timeout(5000).times(numberOfSends)).send(messages.capture());
        var message = messages.getValue();
        assertThat(message.getTo()).containsExactly(email);
        assertThat(message.getText()).doesNotContain(PASSWORD);
        return message.getText().split("#token=", 2)[1].lines().findFirst().orElseThrow();
    }

    private static String credentials(String email) {
        return credentials(email, PASSWORD);
    }

    private static String credentials(String email, String password) {
        return "{\"email\":\"%s\",\"password\":\"%s\"}".formatted(email, password);
    }

    private String emailPayload() {
        return "{\"email\":\"%s\"}".formatted(email);
    }

    private static String reset(String token) {
        return "{\"token\":\"%s\",\"newPassword\":\"%s\"}".formatted(token, NEW_PASSWORD);
    }

    private static String confirmation(String token, String password) {
        return "{\"token\":\"%s\",\"password\":\"%s\"}".formatted(token, password);
    }

    private class Browser {
        private final CookieManager cookies = new CookieManager();
        private final HttpClient http = HttpClient.newBuilder().cookieHandler(cookies)
                .connectTimeout(Duration.ofSeconds(5)).build();

        private String sessionCookie() {
            return cookies.getCookieStore().getCookies().stream()
                    .filter(cookie -> cookie.getName().equals("SESSION")).findFirst().orElseThrow().getValue();
        }

        private Csrf csrf() throws Exception {
            var response = get("/api/auth/csrf");
            assertThat(response.statusCode()).isEqualTo(200);
            var body = json.readTree(response.body());
            return new Csrf(body.get("headerName").asString(), body.get("token").asString());
        }

        private HttpResponse<String> get(String path) throws Exception {
            return http.send(request(path).GET().build(), HttpResponse.BodyHandlers.ofString());
        }

        private HttpResponse<String> deleteAccount(Csrf csrf) throws Exception {
            var deletion = request(DELETE_ACCOUNT).DELETE();
            if (csrf != null) {
                deletion.header(csrf.headerName(), csrf.token());
            }
            return http.send(deletion.build(), HttpResponse.BodyHandlers.ofString());
        }

        private HttpResponse<String> post(String path, String body) throws Exception {
            return post(path, body, csrf());
        }

        private HttpResponse<String> post(String path, String body, Csrf csrf) throws Exception {
            return http.send(postRequest(path, body).header(csrf.headerName(), csrf.token()).build(),
                    HttpResponse.BodyHandlers.ofString());
        }

        private CompletableFuture<HttpResponse<String>> postAsync(String path, String body, Csrf csrf) {
            return http.sendAsync(postRequest(path, body).header(csrf.headerName(), csrf.token()).build(),
                    HttpResponse.BodyHandlers.ofString());
        }

        private HttpResponse<String> rawPost(String path, String body) throws Exception {
            return http.send(postRequest(path, body).build(), HttpResponse.BodyHandlers.ofString());
        }

        private HttpRequest.Builder postRequest(String path, String body) {
            return request(path).header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body));
        }

        private HttpRequest.Builder request(String path) {
            return HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                    .header("X-Forwarded-For", clientIp)
                    .timeout(Duration.ofSeconds(5));
        }
    }

    private record Csrf(String headerName, String token) {}
}
