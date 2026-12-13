package com.patryk.sowon_list.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verifyNoInteractions;

import java.io.IOException;
import java.net.CookieManager;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JOSEObjectType;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.config.oauth2.client.CommonOAuth2Provider;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.util.MultiValueMap;
import org.springframework.web.util.UriComponentsBuilder;

import tools.jackson.databind.json.JsonMapper;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"server.forward-headers-strategy=framework", "SOWON_GOOGLE_CLIENT_ID=false",
                "SOWON_GOOGLE_RETURN_ORIGIN=https://sowonlist.example.test"})
class GoogleSignInTests {
    private static final String PASSWORD = "a long test password";
    private static final String CLIENT_ID = "test-client";
    private static final String FRONTEND_HOME = "https://sowonlist.example.test/";

    private final String subject = UUID.randomUUID().toString();
    private final String gmail = subject + "@gmail.com";
    private final String workspaceEmail = subject + "@example.test";
    private final String clientIp = "2001:db8::" + subject.substring(0, 4) + ":" + subject.substring(4, 8);

    @LocalServerPort
    private int port;
    @Autowired
    private JdbcClient jdbc;
    @Autowired
    private JsonMapper json;
    @Autowired
    private OidcProvider provider;
    @Autowired
    private PasswordEncoder passwords;
    @MockitoBean
    private JavaMailSender mail;

    @AfterEach
    void cleanUpFixtures() {
        jdbc.sql("DELETE FROM spring_session WHERE principal_name IN (SELECT id::text FROM users WHERE email IN (?, ?))")
                .params(gmail, workspaceEmail).update();
        jdbc.sql("DELETE FROM users WHERE email IN (?, ?)").params(gmail, workspaceEmail).update();
        jdbc.sql("DELETE FROM pending_signups WHERE email = ?").param(gmail).update();
        jdbc.sql("DELETE FROM auth_email_flow_attempts WHERE email = ?").param(gmail).update();
        jdbc.sql("DELETE FROM auth_request_limits WHERE client_address = ?").param(clientIp).update();
    }

    @Test
    void signsInBySubjectWithTheSameLocalSessionContractAsPasswordLogin() throws Exception {
        jdbc.sql("INSERT INTO pending_signups (email, password_hash, expires_at) VALUES (?, ?, now() + interval '1 hour')")
                .params(gmail, passwords.encode(PASSWORD)).update();
        var browser = new Browser();
        String oldCsrf = browser.csrf();
        String oldCookie = browser.sessionCookie();
        var callback = browser.signIn(gmail, true, null);
        assertThat(callback.statusCode()).isIn(302, 303);
        assertThat(callback.headers().firstValue("Location")).contains(FRONTEND_HOME + "?googleSignIn=success");
        assertThat(callback.headers().firstValue("Referrer-Policy")).contains("no-referrer");
        assertThat(browser.sessionCookie()).isNotEqualTo(oldCookie);
        var account = json.readTree(browser.get("/api/auth/me").body());
        assertThat(account.get("email").asString()).isEqualTo(gmail);
        assertThat(account.get("signInMethod").asString()).isEqualTo("google");
        String accountId = account.get("accountId").asString();
        assertThat(accountId).isNotBlank();
        assertThat(browser.post("/api/auth/logout", "", oldCsrf).statusCode()).isEqualTo(403);
        assertThat(jdbc.sql("SELECT count(*) FROM pending_signups WHERE email = ?").param(gmail)
                .query(Integer.class).single()).isZero();
        assertThat(jdbc.sql("""
                SELECT count(*) FROM users
                WHERE email = ? AND google_subject = ? AND password_hash IS NULL AND email_verified_at IS NOT NULL
                """).params(gmail, subject).query(Integer.class).single()).isEqualTo(1);

        assertThat(browser.post("/api/auth/logout", "", browser.csrf()).statusCode()).isEqualTo(204);
        assertThat(browser.get("/api/auth/me").statusCode()).isEqualTo(401);
        assertThat(browser.signIn(workspaceEmail, true, "example.test").statusCode()).isIn(302, 303);
        var reauthenticated = json.readTree(browser.get("/api/auth/me").body());
        assertThat(reauthenticated.get("email").asString()).isEqualTo(gmail);
        assertThat(reauthenticated.get("accountId").asString()).isEqualTo(accountId);
        assertThat(browser.post("/api/auth/login", credentials(), browser.csrf()).statusCode()).isEqualTo(401);
        assertThat(browser.post("/api/auth/password-reset/request", "{\"email\":\"%s\"}".formatted(gmail),
                browser.csrf()).statusCode()).isEqualTo(202);
        assertThat(jdbc.sql("""
                SELECT count(*) FROM password_reset_tokens t JOIN users u ON u.id = t.user_id WHERE u.email = ?
                """).param(gmail).query(Integer.class).single()).isZero();
        verifyNoInteractions(mail);
        assertThat(browser.deleteAccount().statusCode()).isEqualTo(204);
        assertThat(browser.get("/api/auth/me").statusCode()).isEqualTo(401);
        assertThat(jdbc.sql("SELECT count(*) FROM users WHERE google_subject = ?").param(subject)
                .query(Integer.class).single()).isZero();
    }

    @Test
    void doesNotLinkGoogleToAnExistingPasswordAccount() throws Exception {
        jdbc.sql("INSERT INTO users (email, password_hash, email_verified_at) VALUES (?, ?, now())")
                .params(gmail, passwords.encode(PASSWORD)).update();

        var browser = new Browser();
        assertFailedReturn(browser.signIn(gmail.toUpperCase(Locale.ROOT), true, null));
        assertThat(browser.get("/api/auth/me").statusCode()).isEqualTo(401);
        assertThat(browser.post("/api/auth/login", credentials(), browser.csrf()).statusCode()).isEqualTo(200);
        assertFailedReturn(browser.signIn(gmail, true, null));
        assertThat(browser.get("/api/auth/me").body()).contains(gmail);
        assertThat(jdbc.sql("SELECT count(*) FROM users WHERE google_subject = ?").param(subject)
                .query(Integer.class).single()).isZero();
    }

    @Test
    void enforcesEmailOwnershipAndBindsTheCallbackToTheBrowserAndIdToken() throws Exception {
        var browser = new Browser();
        assertFailedReturn(browser.signIn(gmail, false, null));
        assertFailedReturn(browser.signIn(workspaceEmail, true, null));

        var flow = browser.start();
        String code = provider.registerCode(subject, workspaceEmail, true, "example.test", flow.getFirst("nonce"));
        assertFailedReturn(new Browser().callback(code, flow.getFirst("state")));
        String invalidCode = provider.registerCode(subject, workspaceEmail, true, "example.test", "different-nonce");
        assertFailedReturn(browser.callback(invalidCode, flow.getFirst("state")));
        assertThat(browser.get("/api/auth/me").statusCode()).isEqualTo(401);
        assertThat(jdbc.sql("SELECT count(*) FROM users WHERE google_subject = ?").param(subject)
                .query(Integer.class).single()).isZero();

        assertThat(browser.signIn(workspaceEmail, true, "example.test").statusCode()).isIn(302, 303);
        assertThat(browser.get("/api/auth/me").body()).contains(workspaceEmail);
    }

    @Test
    void returnsCancelledFlowToSpa() throws Exception {
        var browser = new Browser();
        var flow = browser.start();
        assertFailedReturn(browser.get(GoogleSignIn.CALLBACK
                + "?error=access_denied&state=" + flow.getFirst("state")));
        assertThat(browser.get("/api/auth/me").statusCode()).isEqualTo(401);
    }

    private void assertFailedReturn(HttpResponse<String> response) {
        assertThat(response.statusCode()).isIn(302, 303);
        assertThat(response.headers().firstValue("Location")).contains(FRONTEND_HOME + "?googleSignIn=failed");
        assertThat(response.headers().firstValue("Referrer-Policy")).contains("no-referrer");
    }

    private String credentials() {
        return "{\"email\":\"%s\",\"password\":\"%s\"}".formatted(gmail, PASSWORD);
    }

    private class Browser {
        private final CookieManager cookies = new CookieManager();
        private final HttpClient http = HttpClient.newBuilder().cookieHandler(cookies).build();

        String csrf() throws Exception {
            return json.readTree(get("/api/auth/csrf").body()).get("token").asString();
        }

        String sessionCookie() {
            return cookies.getCookieStore().getCookies().stream().filter(cookie -> cookie.getName().equals("SESSION"))
                    .findFirst().orElseThrow().getValue();
        }

        MultiValueMap<String, String> start() throws Exception {
            var response = get(GoogleSignIn.START);
            assertThat(response.statusCode()).isIn(302, 303);
            var location = UriComponentsBuilder.fromUriString(response.headers().firstValue("Location").orElseThrow())
                    .build();
            assertThat(location.getPath()).isEqualTo("/authorize");
            assertThat(location.getQueryParams().getFirst("code_challenge")).isNotBlank();
            return location.getQueryParams();
        }

        HttpResponse<String> signIn(String email, boolean verified, String hostedDomain) throws Exception {
            var flow = start();
            String code = provider.registerCode(subject, email, verified, hostedDomain, flow.getFirst("nonce"));
            return callback(code, flow.getFirst("state"));
        }

        HttpResponse<String> callback(String code, String state) throws Exception {
            return get(GoogleSignIn.CALLBACK + "?code=" + code + "&state=" + state);
        }

        HttpResponse<String> get(String path) throws Exception {
            return http.send(request(path).GET().build(), HttpResponse.BodyHandlers.ofString());
        }

        HttpResponse<String> deleteAccount() throws Exception {
            var deletion = request("/api/users/me").header("X-CSRF-TOKEN", csrf()).DELETE().build();
            return http.send(deletion, HttpResponse.BodyHandlers.ofString());
        }

        HttpResponse<String> post(String path, String body, String csrf) throws Exception {
            var request = request(path).header("Content-Type", "application/json").header("X-CSRF-TOKEN", csrf)
                    .POST(HttpRequest.BodyPublishers.ofString(body)).build();
            return http.send(request, HttpResponse.BodyHandlers.ofString());
        }

        private HttpRequest.Builder request(String path) {
            return HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                    .header("X-Forwarded-For", clientIp);
        }
    }

    @TestConfiguration(proxyBeanMethods = false)
    static class StubGoogle {
        @Bean
        OidcProvider provider() throws IOException, JOSEException {
            return new OidcProvider();
        }

        @Bean("googleClient")
        ClientRegistrationRepository stubRegistration(OidcProvider provider) {
            return new InMemoryClientRegistrationRepository(CommonOAuth2Provider.GOOGLE.getBuilder("google")
                    .clientId(CLIENT_ID).clientSecret("test-secret").scope("openid", "email")
                    .redirectUri("{baseUrl}" + GoogleSignIn.CALLBACK)
                    .issuerUri(provider.issuer).authorizationUri(provider.issuer + "/authorize")
                    .tokenUri(provider.issuer + "/token").jwkSetUri(provider.issuer + "/jwks").build());
        }
    }

    static final class OidcProvider implements AutoCloseable {
        private final HttpServer server;
        private final String issuer;
        private final RSAKey key = new RSAKeyGenerator(2048).keyID("stub").generate();
        private final Map<String, String> tokens = new ConcurrentHashMap<>();

        OidcProvider() throws IOException, JOSEException {
            server = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
            issuer = "http://localhost:" + server.getAddress().getPort();
            server.createContext("/jwks", exchange -> reply(exchange, 200, new JWKSet(key.toPublicJWK()).toString()));
            server.createContext("/token", exchange -> {
                String form = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                var params = UriComponentsBuilder.fromUriString("?" + form).build().getQueryParams();
                String token = tokens.remove(params.getFirst("code"));
                if (token == null || !params.containsKey("code_verifier")) {
                    reply(exchange, 400, "{\"error\":\"invalid_grant\"}");
                    return;
                }
                reply(exchange, 200, """
                        {"token_type":"Bearer","access_token":"unused","expires_in":60,"id_token":"%s"}
                        """.formatted(token));
            });
            server.start();
        }

        String registerCode(String subject, String email, boolean verified, String hostedDomain, String nonce)
                throws JOSEException {
            Instant now = Instant.now();
            var claims = new JWTClaimsSet.Builder().subject(subject).issuer(issuer).audience(CLIENT_ID)
                    .issueTime(Date.from(now)).expirationTime(Date.from(now.plusSeconds(60)))
                    .claim("email", email).claim("email_verified", verified).claim("nonce", nonce);
            if (hostedDomain != null) {
                claims.claim("hd", hostedDomain);
            }
            var token = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).type(JOSEObjectType.JWT)
                    .keyID(key.getKeyID()).build(), claims.build());
            token.sign(new RSASSASigner(key));
            String code = UUID.randomUUID().toString();
            tokens.put(code, token.serialize());
            return code;
        }

        private static void reply(HttpExchange exchange, int status, String body) throws IOException {
            try (exchange) {
                byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(status, bytes.length);
                exchange.getResponseBody().write(bytes);
            }
        }

        @Override
        public void close() {
            server.stop(0);
        }
    }
}
