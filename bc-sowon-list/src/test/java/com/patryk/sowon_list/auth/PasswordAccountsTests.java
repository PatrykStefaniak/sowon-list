package com.patryk.sowon_list.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.after;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.doCallRealMethod;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.net.CookieManager;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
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
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.patryk.sowon_list.cheapshark.CheapSharkCatalog;
import com.patryk.sowon_list.cheapshark.CheapSharkCatalog.Snapshot;
import com.patryk.sowon_list.cheapshark.CheapSharkCatalog.Status;
import com.patryk.sowon_list.cheapshark.CheapSharkCatalog.StoreEntry;
import com.patryk.sowon_list.cheapshark.CheapSharkClient;
import com.patryk.sowon_list.cheapshark.CheapSharkClient.DealOffer;
import com.patryk.sowon_list.gog.GogClient;
import com.patryk.sowon_list.pricing.ConfirmedOffer;
import com.patryk.sowon_list.pricing.ListingKey;
import com.patryk.sowon_list.pricing.PriceObservation;
import com.patryk.sowon_list.pricing.RegionalStoreAdapter;
import com.patryk.sowon_list.pricing.RegionalStores;
import com.patryk.sowon_list.pricing.StorefrontHttp;
import com.patryk.sowon_list.steam.SteamClient;

import tools.jackson.databind.json.JsonMapper;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "server.forward-headers-strategy=framework")
class PasswordAccountsTests {
    private static final String PASSWORD = "a long example password";
    private static final String NEW_PASSWORD = "another long example password";
    private static final String RESET_REQUEST = "/api/auth/password-reset/request";
    private static final String RESET_CONFIRM = "/api/auth/password-reset/confirm";
    private static final String DELETE_ACCOUNT = "/api/users/me";
    private static final String WISHLIST_ITEMS = "/api/wishlist/items";
    private final String clientIp = "2001:db8::" + UUID.randomUUID().toString().substring(0, 4)
            + ":" + UUID.randomUUID().toString().substring(0, 4);
    private final String email = UUID.randomUUID() + "@example.test";
    private final String otherWishlistEmail = "other-" + email;
    private final String disabledWishlistStore = "wishlist-" + email;

    @LocalServerPort
    private int port;
    @MockitoBean
    private JavaMailSender mail;
    @MockitoBean
    private CheapSharkCatalog cheapSharkCatalog;
    @MockitoBean
    private CheapSharkClient cheapShark;
    @MockitoBean
    private RegionalStores regional;
    @Autowired
    private JdbcClient jdbc;
    @Autowired
    private SessionRepository<?> sessions;
    @Autowired
    private JsonMapper json;

    @AfterEach
    void cleanUpFixtures() {
        jdbc.sql("DELETE FROM spring_session WHERE principal_name IN (SELECT id::text FROM users WHERE email IN (?, ?))")
                .params(email, otherWishlistEmail).update();
        jdbc.sql("DELETE FROM users WHERE email IN (?, ?)").params(email, otherWishlistEmail).update();
        jdbc.sql("""
                DELETE FROM price_history p USING listings l, games g
                WHERE p.listing_id = l.id AND l.game_id = g.id AND g.title = ?
                """).param(email).update();
        jdbc.sql("DELETE FROM listings l USING games g WHERE l.game_id = g.id AND g.title = ?").param(email).update();
        jdbc.sql("DELETE FROM games WHERE title = ?").param(email).update();
        jdbc.sql("DELETE FROM stores WHERE slug = ?").param(disabledWishlistStore).update();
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
        assertThat(otherDevice.post("/api/auth/verify-email", confirmation(confirmation, "wrong password"))
                .statusCode())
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
        long gameId = jdbc.sql("""
                INSERT INTO games (store_id, store_product_id, title)
                VALUES ((SELECT id FROM stores WHERE slug = 'steam'), ?, ?) RETURNING id
                """).params(email, email).query(Long.class).single();
        long listingId = jdbc.sql("""
                INSERT INTO listings (game_id, region_code, url, currency)
                VALUES (?, 'ES', 'https://example.test/game', 'EUR') RETURNING id
                """).param(gameId).query(Long.class).single();
        jdbc.sql("INSERT INTO wishlist_items (user_id, listing_id) VALUES (?, ?)").params(userId, listingId).update();

        assertThat(firstDevice.deleteAccount(null).statusCode()).isEqualTo(403);
        var currentAccount = json.readTree(firstDevice.get("/api/auth/me").body());
        assertThat(currentAccount.get("signInMethod").asString()).isEqualTo("password");
        assertThat(currentAccount.get("accountId").asString()).isEqualTo(Long.toString(userId));
        var wrongAccount = firstDevice.deleteAccount(firstDevice.csrf(), "another-account");
        assertThat(wrongAccount.statusCode()).isEqualTo(409);
        assertThat(json.readTree(wrongAccount.body()).get("code").asString()).isEqualTo("account_changed");
        var deletion = firstDevice.deleteAccount(firstDevice.csrf(), currentAccount.get("accountId").asString());
        assertThat(deletion.statusCode()).isEqualTo(204);
        assertThat(deletion.headers().allValues("Set-Cookie")).anyMatch(cookie ->
                cookie.startsWith("SESSION=") && cookie.contains("Max-Age=0"));
        assertThat(jdbc.sql("SELECT count(*) FROM spring_session WHERE principal_name = ?")
                .param(Long.toString(userId)).query(Integer.class).single()).isZero();
        assertThat(jdbc.sql("SELECT count(*) FROM wishlist_items WHERE user_id = ?")
                .param(userId).query(Integer.class).single()).isZero();
        assertThat(jdbc.sql("SELECT count(*) FROM games WHERE id = ?")
                .param(gameId).query(Integer.class).single()).isEqualTo(1);
        assertThat(jdbc.sql("SELECT count(*) FROM listings WHERE id = ?")
                .param(listingId).query(Integer.class).single()).isEqualTo(1);
        assertThat(firstDevice.get("/api/auth/me").statusCode()).isEqualTo(401);
        assertThat(secondDevice.get("/api/auth/me").statusCode()).isEqualTo(401);
        assertThat(secondDevice.post(RESET_CONFIRM, reset(recoveryToken)).statusCode()).isEqualTo(401);
        assertThat(secondDevice.post("/api/auth/login", credentials(email)).statusCode()).isEqualTo(401);
    }

    @Test
    void loadsOnlyTheCurrentAccountsWishlistWithoutUsingCheapShark() throws Exception {
        var browser = new Browser();
        assertThat(browser.get(WISHLIST_ITEMS).statusCode()).isEqualTo(401);
        assertThat(browser.post("/api/auth/register", credentials(email)).statusCode()).isEqualTo(202);
        assertThat(browser.post("/api/auth/verify-email", confirmation(mailedToken(1), PASSWORD)).statusCode())
                .isEqualTo(201);
        var empty = browser.get(WISHLIST_ITEMS);
        assertThat(empty.statusCode()).isEqualTo(200);
        assertThat(empty.headers().firstValue("Cache-Control")).hasValue("no-store");
        assertThat(json.readTree(empty.body())).isEqualTo(json.readTree("{\"items\":[]}"));

        jdbc.sql("INSERT INTO users (email, password_hash) VALUES (?, 'test')").param(otherWishlistEmail).update();
        long gameId = createDisabledWishlistGame();
        jdbc.sql("""
                INSERT INTO listings (game_id, region_code, url, currency, current_price, is_available, last_checked_at)
                VALUES (?, 'PL', 'https://example.test/pl/game', 'PLN', NULL, false, NULL),
                       (?, 'ES', 'https://example.test/es/game', 'EUR', 12.99, true, '2026-01-03T11:00:00Z'),
                       (?, 'US', 'https://example.test/us/game', 'USD', 14.99, true, '2026-01-03T11:00:00Z')
                """).params(gameId, gameId, gameId).update();
        jdbc.sql("""
                INSERT INTO wishlist_items (user_id, listing_id, target_price, added_at)
                SELECT u.id, l.id, f.target_price, f.added_at
                FROM (VALUES (?, 'PL', NULL, TIMESTAMPTZ '2026-01-02T12:00:00Z'),
                             (?, 'ES', 10.00, TIMESTAMPTZ '2026-01-03T12:00:00Z'),
                             (?, 'US', 9.00, TIMESTAMPTZ '2026-01-04T12:00:00Z'))
                     AS f(email, region, target_price, added_at)
                JOIN users u ON u.email = f.email
                JOIN listings l ON l.region_code = f.region AND l.game_id = ?
                """).params(email, email, otherWishlistEmail, gameId).update();

        var response = browser.get(WISHLIST_ITEMS);
        assertThat(response.statusCode()).isEqualTo(200);
        assertThat(json.readTree(response.body())).isEqualTo(json.readTree("""
                {"items":[
                  {
                    "storeId":"%1$s","productId":"game/123","region":"ES","storeName":"%1$s","title":"%2$s",
                    "coverUrl":"https://example.test/cover.jpg","url":"https://example.test/es/game","currency":"EUR",
                    "currentPrice":12.99,"targetPrice":10.00,"isAvailable":true,
                    "lastCheckedAt":"2026-01-03T11:00:00Z","addedAt":"2026-01-03T12:00:00Z"
                  },
                  {
                    "storeId":"%1$s","productId":"game/123","region":"PL","storeName":"%1$s","title":"%2$s",
                    "coverUrl":"https://example.test/cover.jpg","url":"https://example.test/pl/game","currency":"PLN",
                    "currentPrice":null,"targetPrice":null,"isAvailable":false,
                    "lastCheckedAt":null,"addedAt":"2026-01-02T12:00:00Z"
                  }
                ]}
                """.formatted(disabledWishlistStore, email)));
        verifyNoInteractions(cheapShark, cheapSharkCatalog);
    }

    @Test
    void editsAndClearsOnlyTheSignedInAccountsTarget() throws Exception {
        var browser = new Browser();
        String itemPath = WISHLIST_ITEMS + "?storeId=" + disabledWishlistStore + "&productId=game%2F123&region=";
        String setTarget = "{\"targetPrice\":8.25}";
        assertThat(browser.patch(itemPath + "ES", setTarget, browser.csrf()).statusCode()).isEqualTo(401);
        assertThat(browser.post("/api/auth/register", credentials(email)).statusCode()).isEqualTo(202);
        assertThat(browser.post("/api/auth/verify-email", confirmation(mailedToken(1), PASSWORD)).statusCode())
                .isEqualTo(201);
        assertThat(browser.patch(itemPath + "ES", setTarget, null).statusCode()).isEqualTo(403);
        var csrf = browser.csrf();

        jdbc.sql("INSERT INTO users (email, password_hash) VALUES (?, 'test')").param(otherWishlistEmail).update();
        long gameId = createDisabledWishlistGame();
        jdbc.sql("""
                INSERT INTO listings (game_id, region_code, url, currency, current_price, is_available)
                VALUES (?, 'ES', 'https://example.test/es/game', 'EUR', 12.99, false),
                       (?, 'PL', 'https://example.test/pl/game', 'PLN', 49.99, true)
                """).params(gameId, gameId).update();
        jdbc.sql("""
                INSERT INTO wishlist_items (user_id, listing_id, target_price)
                SELECT u.id, l.id, 9.00 FROM users u, listings l
                WHERE l.game_id = ? AND (u.email = ? OR (u.email = ? AND l.region_code = 'ES'))
                """).params(gameId, otherWishlistEmail, email).update();

        var before = json.readTree(browser.get(WISHLIST_ITEMS).body()).get("items").get(0);
        assertThat(browser.patch(WISHLIST_ITEMS, setTarget, csrf).statusCode()).isEqualTo(400);
        assertThat(browser.patch(itemPath + "es", setTarget, csrf).statusCode()).isEqualTo(400);
        for (String invalidBody : List.of("{}", "{\"targetPrice\":-1}", "{\"targetPrice\":1.234}",
                "{\"targetPrice\":100000000}", "{\"targetPrice\":{}}", "{\"targetPrice\":\"\"}",
                "{\"targetPrice\":\"8.25\"}")) {
            assertThat(browser.patch(itemPath + "ES", invalidBody, csrf).statusCode()).isEqualTo(400);
        }
        assertThat(browser.patch(itemPath + "PL", setTarget, csrf).statusCode()).isEqualTo(404);
        assertThat(json.readTree(browser.get(WISHLIST_ITEMS).body()).get("items").get(0)).isEqualTo(before);

        var updated = browser.patch(itemPath + "ES", setTarget, csrf);
        assertThat(updated.statusCode()).isEqualTo(200);
        assertThat(updated.headers().firstValue("Cache-Control")).hasValue("no-store");
        var item = json.readTree(updated.body());
        assertThat(item.get("targetPrice").decimalValue()).isEqualByComparingTo("8.25");
        assertThat(item.get("currentPrice")).isEqualTo(before.get("currentPrice"));
        assertThat(item.get("addedAt")).isEqualTo(before.get("addedAt"));
        assertThat(json.readTree(browser.get(WISHLIST_ITEMS).body()).get("items").get(0)).isEqualTo(item);

        var cleared = browser.patch(itemPath + "ES", "{\"targetPrice\":null}", csrf);
        assertThat(cleared.statusCode()).isEqualTo(200);
        assertThat(json.readTree(cleared.body()).get("targetPrice").isNull()).isTrue();
        assertThat(json.readTree(browser.get(WISHLIST_ITEMS).body()).get("items").get(0).get("targetPrice").isNull())
                .isTrue();
        assertThat(jdbc.sql("""
                SELECT w.target_price FROM wishlist_items w JOIN users u ON u.id = w.user_id WHERE u.email = ?
                """).param(otherWishlistEmail).query(BigDecimal.class).list())
                .containsExactly(new BigDecimal("9.00"), new BigDecimal("9.00"));
        verifyNoInteractions(cheapShark, cheapSharkCatalog);
    }

    @Test
    void removesOnlyTheSignedInAccountsWishlistItemAndPreservesPricingData() throws Exception {
        var browser = new Browser();
        String itemPath = WISHLIST_ITEMS + "?storeId=" + disabledWishlistStore + "&productId=game%2F123&region=";
        assertThat(browser.delete(itemPath + "ES", browser.csrf()).statusCode()).isEqualTo(401);
        assertThat(browser.post("/api/auth/register", credentials(email)).statusCode()).isEqualTo(202);
        assertThat(browser.post("/api/auth/verify-email", confirmation(mailedToken(1), PASSWORD)).statusCode())
                .isEqualTo(201);
        assertThat(browser.delete(itemPath + "ES", null).statusCode()).isEqualTo(403);
        var csrf = browser.csrf();
        assertThat(browser.delete(WISHLIST_ITEMS, csrf).statusCode()).isEqualTo(400);
        assertThat(browser.delete(itemPath + "es", csrf).statusCode()).isEqualTo(400);

        jdbc.sql("INSERT INTO users (email, password_hash) VALUES (?, 'test')").param(otherWishlistEmail).update();
        long gameId = createDisabledWishlistGame();
        jdbc.sql("""
                INSERT INTO listings (game_id, region_code, url, currency, current_price, is_available)
                VALUES (?, 'ES', 'https://example.test/es/game', 'EUR', 12.99, false),
                       (?, 'PL', 'https://example.test/pl/game', 'PLN', 49.99, true)
                """).params(gameId, gameId).update();
        jdbc.sql("""
                INSERT INTO price_history (listing_id, price, currency)
                SELECT id, current_price, currency FROM listings WHERE game_id = ?
                """).param(gameId).update();
        jdbc.sql("""
                INSERT INTO wishlist_items (user_id, listing_id, target_price)
                SELECT u.id, l.id, 9.00 FROM users u, listings l
                WHERE l.game_id = ? AND (u.email = ? OR (u.email = ? AND l.region_code = 'ES'))
                """).params(gameId, email, otherWishlistEmail).update();

        var removed = browser.delete(itemPath + "ES", csrf);
        assertThat(removed.statusCode()).isEqualTo(204);
        assertThat(removed.body()).isEmpty();
        assertThat(browser.delete(itemPath + "ES", csrf).statusCode()).isEqualTo(204);
        var remaining = json.readTree(browser.get(WISHLIST_ITEMS).body()).get("items");
        assertThat(remaining.size()).isEqualTo(1);
        assertThat(remaining.get(0).get("region").asString()).isEqualTo("PL");
        assertThat(browser.delete(itemPath + "PL", csrf).statusCode()).isEqualTo(204);
        assertThat(json.readTree(browser.get(WISHLIST_ITEMS).body()).get("items").size()).isZero();
        assertThat(browser.patch(itemPath + "ES", "{\"targetPrice\":8.25}", csrf).statusCode()).isEqualTo(404);

        assertThat(jdbc.sql("""
                SELECT w.target_price FROM wishlist_items w JOIN users u ON u.id = w.user_id WHERE u.email = ?
                """).param(otherWishlistEmail).query(BigDecimal.class).list()).containsExactly(new BigDecimal("9.00"));
        assertThat(jdbc.sql("""
                SELECT l.region_code, l.current_price, p.price FROM games g
                JOIN listings l ON l.game_id = g.id JOIN price_history p ON p.listing_id = l.id
                WHERE g.id = ? ORDER BY l.region_code
                """).param(gameId).query((row, number) ->
                        row.getString(1) + "/" + row.getBigDecimal(2) + "/" + row.getBigDecimal(3)).list())
                .containsExactly("ES/12.99/12.99", "PL/49.99/49.99");
        verifyNoInteractions(cheapShark, cheapSharkCatalog);
    }

    @Test
    void canAddAndDeleteTheSameListingConcurrently() throws Exception {
        var browser = new Browser();
        signInForWishlist(browser);
        String productId = String.valueOf(UUID.randomUUID().getLeastSignificantBits() & Long.MAX_VALUE);
        when(cheapShark.lookupDeal("offer")).thenReturn(new DealOffer("2", productId, email, BigDecimal.TEN, null, null));
        String add = """
                {"items":[{"storeId":"cheapshark:2","dealId":"offer","region":"US","targetPrice":%s}]}
                """;
        String deletePath = WISHLIST_ITEMS + "?storeId=cheapshark%3A2&productId=" + productId + "&region=US";
        assertThat(browser.post(WISHLIST_ITEMS, add.formatted("4.00")).statusCode()).isEqualTo(201);

        var csrf = browser.csrf();
        var deletion = browser.deleteAsync(deletePath, csrf);
        var addition = browser.postAsync(WISHLIST_ITEMS, add.formatted("6.00"), csrf);
        assertThat(deletion.get(10, TimeUnit.SECONDS).statusCode()).isEqualTo(204);
        var result = addition.get(10, TimeUnit.SECONDS);
        assertThat(result.statusCode()).isIn(201, 409);

        var items = json.readTree(browser.get(WISHLIST_ITEMS).body()).get("items");
        if (result.statusCode() == 201) {
            assertThat(items.size()).isEqualTo(1);
            assertThat(items.get(0).get("targetPrice").decimalValue()).isEqualByComparingTo("6.00");
        } else {
            assertThat(items.size()).isZero();
        }
    }

    @Test
    void savesSeparateSellerListingsAndReusesThemOnRetry() throws Exception {
        var browser = new Browser();
        assertThat(browser.post(WISHLIST_ITEMS, "{}").statusCode()).isEqualTo(401);
        signInForWishlist(browser);
        String productId = String.valueOf(UUID.randomUUID().getLeastSignificantBits() & Long.MAX_VALUE);
        when(cheapShark.lookupDeal("first+offer=")).thenReturn(
                new DealOffer("2", productId, email, new BigDecimal("19.99"), null, null));
        when(cheapShark.lookupDeal("second=")).thenReturn(
                new DealOffer("3", productId, email, new BigDecimal("14.99"), null, null));
        String batch = """
                {"items":[
                  {"storeId":"cheapshark:2","dealId":"first%2Boffer%3D","region":"US","targetPrice":15},
                  {"storeId":"cheapshark:3","dealId":"second%3D","region":"US"},
                  {"storeId":"cheapshark:2","dealId":"first+offer=","region":"US","targetPrice":15.00}
                ]}
                """;
        assertThat(browser.rawPost(WISHLIST_ITEMS, batch).statusCode()).isEqualTo(403);
        var csrf = browser.csrf();
        var first = browser.postAsync(WISHLIST_ITEMS, batch, csrf);
        var second = browser.postAsync(WISHLIST_ITEMS, batch, csrf);
        var firstResult = first.get(10, TimeUnit.SECONDS);
        var secondResult = second.get(10, TimeUnit.SECONDS);
        assertThat(List.of(firstResult.statusCode(), secondResult.statusCode())).containsExactlyInAnyOrder(201, 200);
        var created = firstResult.statusCode() == 201 ? firstResult : secondResult;
        var items = json.readTree(created.body()).get("items");
        assertThat(items.size()).isEqualTo(2);
        assertThat(items.get(0).get("url").asString())
                .isEqualTo("https://www.cheapshark.com/redirect?dealID=first%2Boffer%3D");
        assertThat(items.get(1).get("storeId").asString()).isEqualTo("cheapshark:3");

        when(cheapShark.lookupDeal("first+offer=")).thenReturn(
                new DealOffer("2", productId, email, new BigDecimal("15.99"), null, null));
        var retry = browser.post(WISHLIST_ITEMS, batch);
        assertThat(retry.statusCode()).isEqualTo(200);
        var firstItem = json.readTree(retry.body()).get("items").get(0);
        assertThat(firstItem.get("status").asString()).isEqualTo("alreadyPresent");
        assertThat(firstItem.get("addedAt").asString()).isEqualTo(items.get(0).get("addedAt").asString());
        assertThat(jdbc.sql("""
                SELECT s.slug, g.store_product_id, l.region_code, l.current_price
                FROM wishlist_items w JOIN users u ON u.id = w.user_id JOIN listings l ON l.id = w.listing_id
                JOIN games g ON g.id = l.game_id JOIN stores s ON s.id = g.store_id
                WHERE u.email = ? ORDER BY s.slug
                """).param(email).query((row, number) -> row.getString("slug") + "/" + row.getString("store_product_id")
                        + "/" + row.getString("region_code") + "/" + row.getBigDecimal("current_price")).list())
                .containsExactly("cheapshark:2/" + productId + "/US/15.99", "cheapshark:3/" + productId + "/US/14.99");
        assertThat(jdbc.sql("""
                SELECT p.price FROM price_history p JOIN listings l ON l.id = p.listing_id
                JOIN games g ON g.id = l.game_id JOIN stores s ON s.id = g.store_id
                WHERE g.title = ? AND s.slug = 'cheapshark:2' ORDER BY p.id
                """).param(email).query(BigDecimal.class).list())
                .containsExactly(new BigDecimal("19.99"), new BigDecimal("15.99"));
    }

    @Test
    void rejectsMismatchedSellersAndRollsBackAWholeBatchOnConflict() throws Exception {
        var browser = new Browser();
        signInForWishlist(browser);
        String productId = String.valueOf(UUID.randomUUID().getLeastSignificantBits() & Long.MAX_VALUE);
        when(cheapShark.lookupDeal("a")).thenReturn(new DealOffer("2", productId, email, BigDecimal.TEN, null, null));
        when(cheapShark.lookupDeal("b")).thenReturn(new DealOffer("3", productId, email, BigDecimal.TEN, null, null));
        assertThat(browser.post(WISHLIST_ITEMS, """
                {"items":[{"storeId":"cheapshark:3","dealId":"a","region":"US"}]}
                """).statusCode()).isEqualTo(400);
        assertThat(browser.post(WISHLIST_ITEMS, """
                {"items":[{"storeId":"cheapshark:3","dealId":"b","region":"US"}]}
                """).statusCode()).isEqualTo(201);
        var conflict = browser.post(WISHLIST_ITEMS, """
                {"items":[
                  {"storeId":"cheapshark:2","dealId":"a","region":"US"},
                  {"storeId":"cheapshark:3","dealId":"b","region":"US","targetPrice":5}
                ]}
                """);
        assertThat(conflict.statusCode()).isEqualTo(409);
        assertThat(json.readTree(conflict.body()).get("itemIndex").asInt()).isEqualTo(1);
        assertThat(jdbc.sql("""
                SELECT s.slug FROM games g JOIN stores s ON s.id = g.store_id WHERE g.title = ?
                """).param(email).query(String.class).list()).containsExactly("cheapshark:3");
    }

    @Nested
    class RegionalWishlist {
        private final Browser browser = new Browser();
        private final SteamClient steam = mock(SteamClient.class);
        private final GogClient gog = mock(GogClient.class);
        private final String product = Integer.toUnsignedString(UUID.randomUUID().hashCode() | Integer.MIN_VALUE);
        private final String path = WISHLIST_ITEMS + "?storeId=steam&productId=" + product + "&region=PL";

        @BeforeEach
        void prepare() throws Exception {
            signInForWishlist(browser);
            enable(steam, "steam", "PL");
            enable(gog, "gog", "PL");
            enable(gog, "gog", "ES");
        }

        private void enable(RegionalStoreAdapter adapter, String slug, String region) {
            doCallRealMethod().when(adapter).requireProductId(anyString());
            when(regional.adapter(slug, region)).thenReturn(Optional.of(adapter));
        }

        private ConfirmedOffer offer(String slug, String id, String region) {
            var key = new ListingKey(slug, id, region);
            var quote = new PriceObservation(key, RegionalStores.markets(slug).get(region),
                    new BigDecimal("19.99"), OffsetDateTime.now(ZoneOffset.UTC));
            return new ConfirmedOffer(quote, "https://example.test/" + slug + "/" + id, email, null, null);
        }

        private String steamItem(int target) {
            return """
                    {"storeId":"steam","productId":"%s","region":"PL","targetPrice":%d}
                    """.formatted(product, target);
        }

        private String batch(String... items) {
            return "{\"items\":[" + String.join(",", items) + "]}";
        }

        private long listingId() {
            return jdbc.sql("""
                    SELECT l.id FROM listings l JOIN games g ON g.id = l.game_id
                    WHERE g.title = ? AND l.region_code = 'PL'
                    """).param(email).query(Long.class).single();
        }

        @Test
        void verifiesDistinctOffersBeforeWritingAndPreservesInputOrder() throws Exception {
            when(steam.confirm(product, "PL")).thenAnswer(call -> {
                assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
                return Optional.of(offer("steam", product, "PL"));
            });
            when(gog.confirm(anyString(), anyString())).thenAnswer(call ->
                    Optional.of(offer("gog", call.getArgument(0), call.getArgument(1))));
            when(cheapShark.lookupDeal("deal=")).thenReturn(new DealOffer("2", product, email, BigDecimal.TEN, null, null));
            String request = """
                    {"items":[
                      {"storeId":"steam","productId":"%1$s","region":"PL","currentPrice":0,
                       "currency":"USD","url":"https://example.test/forged","title":"Fake"},
                      {"storeId":"gog","productId":"%1$s","region":"ES"},
                      {"storeId":"cheapshark:2","dealId":"deal%%3D","region":"US"},
                      {"storeId":"gog","productId":"%1$s","region":"PL"},
                      {"storeId":"gog","productId":"%1$s1","region":"PL"},
                      {"storeId":"steam","productId":"%1$s","region":"PL"}
                    ]}
                    """.formatted(product);
            assertThat(browser.rawPost(WISHLIST_ITEMS, request).statusCode()).isEqualTo(403);
            var response = browser.post(WISHLIST_ITEMS, request);
            assertThat(response.statusCode()).isEqualTo(201);
            var rows = json.readTree(response.body()).get("items");
            assertThat(rows.size()).isEqualTo(5);
            assertThat(rows.get(0).get("storeId").asString()).isEqualTo("steam");
            assertThat(rows.get(0).get("currentPrice").decimalValue()).isEqualByComparingTo("19.99");
            assertThat(rows.get(0).get("title").asString()).isEqualTo(email);
            assertThat(rows.get(0).get("currency").asString()).isEqualTo("PLN");
            assertThat(rows.get(0).get("url").asString()).isEqualTo("https://example.test/steam/" + product);
            assertThat(rows.get(1).get("currency").asString()).isEqualTo("EUR");
            assertThat(rows.get(2).get("storeId").asString()).isEqualTo("cheapshark:2");
            assertThat(rows.get(3).get("region").asString()).isEqualTo("PL");
            assertThat(rows.get(4).get("productId").asString()).isEqualTo(product + "1");
            verify(steam).confirm(product, "PL");
            assertThat(jdbc.sql("""
                    SELECT count(*) FROM price_history p JOIN listings l ON p.listing_id = l.id
                    JOIN games g ON g.id = l.game_id WHERE g.title = ?
                    """).param(email).query(Long.class).single()).isEqualTo(5);
        }

        @Test
        void concurrentAddsShareOneListingButEachAccountControlsItsTarget() throws Exception {
            when(steam.confirm(product, "PL")).thenAnswer(call -> Optional.of(offer("steam", product, "PL")));
            var csrf = browser.csrf();
            var first = browser.postAsync(WISHLIST_ITEMS, batch(steamItem(8)), csrf);
            var second = browser.postAsync(WISHLIST_ITEMS, batch(steamItem(8)), csrf);
            assertThat(List.of(first.get(10, TimeUnit.SECONDS).statusCode(), second.get(10, TimeUnit.SECONDS).statusCode()))
                    .containsExactlyInAnyOrder(200, 201);
            long listing = listingId();
            jdbc.sql("""
                    INSERT INTO users (email, password_hash, email_verified_at)
                    SELECT ?, password_hash, now() FROM users WHERE email = ?
                    """).params(otherWishlistEmail, email).update();
            var other = new Browser();
            assertThat(other.post("/api/auth/login", credentials(otherWishlistEmail)).statusCode()).isEqualTo(200);
            assertThat(other.post(WISHLIST_ITEMS, batch(steamItem(11))).statusCode()).isEqualTo(201);
            clearInvocations(steam);
            assertThat(browser.patch(path, "{\"targetPrice\":7}", csrf).statusCode()).isEqualTo(200);
            assertThat(jdbc.sql("SELECT target_price FROM wishlist_items WHERE listing_id = ? ORDER BY target_price")
                    .param(listing).query(BigDecimal.class).list())
                    .containsExactly(new BigDecimal("7.00"), new BigDecimal("11.00"));
            assertThat(browser.delete(path, csrf).statusCode()).isEqualTo(204);
            assertThat(json.readTree(other.get(WISHLIST_ITEMS).body()).get("items").size()).isEqualTo(1);
            assertThat(other.delete(path, other.csrf()).statusCode()).isEqualTo(204);
            verifyNoInteractions(steam, cheapShark, cheapSharkCatalog);
            assertThat(listingId()).isEqualTo(listing);
            jdbc.sql("UPDATE listings SET next_check_at = now() - INTERVAL '1 day' WHERE id = ?").param(listing).update();
            assertThat(browser.post(WISHLIST_ITEMS, batch(steamItem(9))).statusCode()).isEqualTo(201);
            assertThat(listingId()).isEqualTo(listing);
            assertThat(jdbc.sql("SELECT next_check_at > last_checked_at FROM listings WHERE id = ?")
                    .param(listing).query(Boolean.class).single()).isTrue();
            assertThat(jdbc.sql("SELECT count(*) FROM price_history WHERE listing_id = ?")
                    .param(listing).query(Long.class).single()).isOne();
        }

        @Test
        void rollsBackEarlierSellersOnConflictAndNeverReinterpretsExistingTargets() throws Exception {
            when(steam.confirm(product, "PL")).thenAnswer(call -> Optional.of(offer("steam", product, "PL")));
            when(cheapShark.lookupDeal("deal")).thenReturn(new DealOffer("2", product, email, BigDecimal.TEN, null, null));
            assertThat(browser.post(WISHLIST_ITEMS, batch(steamItem(10))).statusCode()).isEqualTo(201);
            long listing = listingId();
            var conflict = browser.post(WISHLIST_ITEMS, batch(
                    "{\"storeId\":\"cheapshark:2\",\"dealId\":\"deal\",\"region\":\"US\"}", steamItem(8)));
            assertThat(conflict.statusCode()).isEqualTo(409);
            assertThat(json.readTree(conflict.body()).get("itemIndex").asInt()).isEqualTo(1);
            assertThat(jdbc.sql("SELECT count(*) FROM games WHERE title = ?").param(email).query(Long.class).single())
                    .isOne();
            jdbc.sql("UPDATE listings SET currency = 'EUR' WHERE id = ?").param(listing).update();
            assertThat(browser.post(WISHLIST_ITEMS, batch(steamItem(10))).statusCode()).isEqualTo(409);
            assertThat(jdbc.sql("SELECT currency FROM listings WHERE id = ?").param(listing).query(String.class).single())
                    .isEqualTo("EUR");
        }

        @Test
        void rechecksTheAccountAfterConfirmationBeforeSaving() throws Exception {
            when(steam.confirm(product, "PL")).thenAnswer(call -> {
                jdbc.sql("UPDATE users SET credential_version = credential_version + 1 WHERE email = ?")
                        .param(email).update();
                return Optional.of(offer("steam", product, "PL"));
            });
            assertThat(browser.post(WISHLIST_ITEMS, batch(steamItem(8))).statusCode()).isEqualTo(401);
            assertThat(jdbc.sql("SELECT count(*) FROM games WHERE title = ?").param(email).query(Long.class).single())
                    .isZero();
        }

        @Test
        void validatesTheEntireBatchBeforeLookups() throws Exception {
            String tooMany = batch(java.util.Collections.nCopies(11, steamItem(1)).toArray(String[]::new));
            assertThat(browser.post(WISHLIST_ITEMS, tooMany).statusCode()).isEqualTo(400);
            for (String invalid : List.of(
                    "{\"storeId\":\"steam\",\"dealId\":\"a\",\"region\":\"PL\"}",
                    "{\"storeId\":\"steam\",\"productId\":\"4294967296\",\"region\":\"PL\"}",
                    "{\"storeId\":\"steam\",\"productId\":\"1\",\"region\":\"ZZ\"}",
                    "{\"storeId\":\"gog\",\"productId\":\"1\",\"dealId\":\"a\",\"region\":\"PL\"}",
                    "{\"storeId\":\"gog\",\"region\":\"PL\"}",
                    "{\"storeId\":\"gog\",\"productId\":\"1\",\"region\":\"PL\",\"targetPrice\":1.234}",
                    "{\"storeId\":\"cheapshark:2\",\"productId\":\"1\",\"region\":\"US\"}",
                    "{\"storeId\":\"cheapshark:2\",\"dealId\":\"a\",\"region\":\"PL\"}",
                    "{\"storeId\":\"epic-games\",\"productId\":\"1\",\"region\":\"PL\"}")) {
                var response = browser.post(WISHLIST_ITEMS, batch(steamItem(1), invalid));
                assertThat(response.statusCode()).as(invalid).isEqualTo(400);
                assertThat(json.readTree(response.body()).get("itemIndex").asInt()).isEqualTo(1);
            }
            verify(steam, never()).confirm(anyString(), anyString());
            verify(gog, never()).confirm(anyString(), anyString());
            verifyNoInteractions(cheapShark, cheapSharkCatalog);
        }

        @Test
        void distinguishesMissingMismatchedAndThrottledOffersWithoutSaving() throws Exception {
            when(steam.confirm(product, "PL")).thenAnswer(call -> Optional.of(offer("steam", product, "PL")));
            when(gog.confirm(product, "PL")).thenReturn(Optional.empty())
                    .thenReturn(Optional.of(offer("gog", product, "ES")))
                    .thenThrow(StorefrontHttp.busy());
            String request = batch(steamItem(5),
                    "{\"storeId\":\"gog\",\"productId\":\"" + product + "\",\"region\":\"PL\"}");
            for (int expected : List.of(404, 502, 503)) {
                var response = browser.post(WISHLIST_ITEMS, request);
                assertThat(response.statusCode()).isEqualTo(expected);
                assertThat(json.readTree(response.body()).get("itemIndex").asInt()).isEqualTo(1);
                if (expected == 503) {
                    assertThat(response.headers().firstValue("Retry-After")).isPresent();
                }
            }
            assertThat(jdbc.sql("SELECT count(*) FROM games WHERE title = ?").param(email).query(Long.class).single())
                    .isZero();
            verifyNoInteractions(cheapShark, cheapSharkCatalog);
        }
    }

    private long createDisabledWishlistGame() {
        long storeId = jdbc.sql("""
                INSERT INTO stores (slug, name, source, enabled)
                VALUES (?, ?, 'regional', false) RETURNING id
                """).params(disabledWishlistStore, disabledWishlistStore).query(Long.class).single();
        return jdbc.sql("""
                INSERT INTO games (store_id, store_product_id, title, cover_url)
                VALUES (?, 'game/123', ?, 'https://example.test/cover.jpg') RETURNING id
                """).params(storeId, email).query(Long.class).single();
    }

    private void signInForWishlist(Browser browser) throws Exception {
        assertThat(browser.post("/api/auth/register", credentials(email)).statusCode()).isEqualTo(202);
        assertThat(browser.post("/api/auth/verify-email", confirmation(mailedToken(1), PASSWORD)).statusCode())
                .isEqualTo(201);
        when(cheapSharkCatalog.snapshot()).thenReturn(new Snapshot(
                List.of(new StoreEntry("cheapshark:2", "GamersGate", "US"),
                        new StoreEntry("cheapshark:3", "GreenManGaming", "US")),
                Status.FRESH, null));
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

        private HttpResponse<String> delete(String path, Csrf csrf) throws Exception {
            return http.send(deleteRequest(path, csrf).build(), HttpResponse.BodyHandlers.ofString());
        }

        private CompletableFuture<HttpResponse<String>> deleteAsync(String path, Csrf csrf) {
            return http.sendAsync(deleteRequest(path, csrf).build(), HttpResponse.BodyHandlers.ofString());
        }

        private HttpResponse<String> patch(String path, String body, Csrf csrf) throws Exception {
            var patch = request(path).header("Content-Type", "application/json")
                    .method("PATCH", HttpRequest.BodyPublishers.ofString(body));
            if (csrf != null) {
                patch.header(csrf.headerName(), csrf.token());
            }
            return http.send(patch.build(), HttpResponse.BodyHandlers.ofString());
        }

        private HttpResponse<String> deleteAccount(Csrf csrf) throws Exception {
            return deleteAccount(csrf, null);
        }

        private HttpResponse<String> deleteAccount(Csrf csrf, String expectedAccount) throws Exception {
            var deletion = deleteRequest(DELETE_ACCOUNT, csrf);
            if (expectedAccount != null) {
                deletion.header("X-Expected-Account", expectedAccount);
            }
            return http.send(deletion.build(), HttpResponse.BodyHandlers.ofString());
        }

        private HttpRequest.Builder deleteRequest(String path, Csrf csrf) {
            var deletion = request(path).DELETE();
            if (csrf != null) {
                deletion.header(csrf.headerName(), csrf.token());
            }
            return deletion;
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
