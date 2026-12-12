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
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import tools.jackson.databind.json.JsonMapper;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class PasswordAccountsTests {
    private static final String PASSWORD = "a long example password";
    private final String email = UUID.randomUUID() + "@example.test";

    @LocalServerPort
    private int port;
    @MockitoBean
    private JavaMailSender mail;
    @Autowired
    private JdbcClient jdbc;
    @Autowired
    private JsonMapper json;

    @AfterEach
    void cleanUpFixtures() {
        jdbc.sql("DELETE FROM spring_session WHERE principal_name IN (SELECT id::text FROM users WHERE email = ?)")
                .param(email).update();
        jdbc.sql("DELETE FROM users WHERE email = ?").param(email).update();
        jdbc.sql("DELETE FROM pending_signups WHERE email = ?").param(email).update();
        jdbc.sql("DELETE FROM auth_email_sends WHERE email = ?").param(email).update();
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
        assertThat(browser.post("/api/auth/register", credentials(email)).statusCode()).isEqualTo(202);
        String originalToken = mailedToken(1);
        String payload = "{\"email\":\"%s\"}".formatted(email);
        assertThat(browser.post("/api/auth/verification/resend", payload).statusCode()).isEqualTo(202);
        verify(mail, after(150).times(1)).send(any(SimpleMailMessage.class));

        jdbc.sql("UPDATE auth_email_sends SET sent_at = now() - INTERVAL '2 minutes' WHERE email = ?")
                .param(email).update();
        var csrf = browser.csrf();
        var first = browser.postAsync("/api/auth/verification/resend", payload, csrf);
        var second = browser.postAsync("/api/auth/verification/resend", payload, csrf);
        assertThat(first.get(5, TimeUnit.SECONDS).statusCode()).isEqualTo(202);
        assertThat(second.get(5, TimeUnit.SECONDS).statusCode()).isEqualTo(202);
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

    private String mailedToken(int numberOfSends) {
        var messages = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail, timeout(5000).times(numberOfSends)).send(messages.capture());
        var message = messages.getValue();
        assertThat(message.getTo()).containsExactly(email);
        assertThat(message.getText()).doesNotContain(PASSWORD);
        return message.getText().split("#token=", 2)[1].lines().findFirst().orElseThrow();
    }

    private static String credentials(String email) {
        return "{\"email\":\"%s\",\"password\":\"%s\"}".formatted(email, PASSWORD);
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
                    .timeout(Duration.ofSeconds(5));
        }
    }

    private record Csrf(String headerName, String token) {}
}
