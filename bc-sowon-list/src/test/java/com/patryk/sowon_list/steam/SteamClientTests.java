package com.patryk.sowon_list.steam;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.headerDoesNotExist;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import java.math.BigDecimal;
import java.net.http.HttpTimeoutException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import com.patryk.sowon_list.pricing.ListingKey;
import com.patryk.sowon_list.pricing.PriceObservation;
import com.patryk.sowon_list.pricing.PricingMetrics;
import com.patryk.sowon_list.pricing.RegionalStores;
import com.patryk.sowon_list.pricing.StorefrontHttp;
import com.patryk.sowon_list.pricing.StorefrontHttp.Unavailable;

class SteamClientTests {
    private static final String BASE = "https://store.steampowered.com";
    private static final String SEARCH = BASE + "/api/storesearch/?term=Portal&l=english&cc=pl";
    private static final String DETAILS = BASE + "/api/appdetails?appids=";
    private static final String CONFIRM = DETAILS + "620&cc=pl&l=english&filters=basic,price_overview";
    private static final String REFRESH = DETAILS + "620&cc=pl&filters=price_overview";
    private static final Instant START = Instant.parse("2026-12-16T12:00:00Z");
    private final Clock clock = mock(Clock.class);
    private MockRestServiceServer server;
    private RestClient http;
    private SteamClient client;
    private final PricingMetrics metrics = new PricingMetrics();

    @BeforeEach
    void setUp() {
        when(clock.instant()).thenReturn(START);
        when(clock.getZone()).thenReturn(ZoneOffset.UTC);
        var builder = StorefrontHttp.clientBuilder();
        server = MockRestServiceServer.bindTo(builder).build();
        http = builder.build();
        client = new SteamClient(http, clock, 3, 30, metrics);
    }

    @AfterEach
    void verifyRequests() {
        server.verify();
    }

    @Test
    void registersOnlyWhenExplicitlyEnabled() {
        var context = new ApplicationContextRunner()
                .withUserConfiguration(SteamClient.class, RegionalStores.class, PricingMetrics.class);
        context.run(app -> assertThat(app.getBean(RegionalStores.class).adapter("steam", "PL")).isEmpty());
        context.withPropertyValues("sowon.steam.enabled=true").run(app ->
                assertThat(app.getBean(RegionalStores.class).adapter("steam", "PL"))
                        .contains(app.getBean(SteamClient.class)));
    }

    @Test
    void searchesWithEncodedTitleAndOnlyReturnsPricedAppsInTheRequestedCurrency() {
        json(BASE + "/api/storesearch/?term=A%2BB%20%26%20C%3F%23&l=english&cc=pl", """
                {"items":[
                  {"type":"app","id":620,"name":"Portal 2","tiny_image":"cover",
                   "price":{"currency":"PLN","initial":4049,"final":4049}},
                  {"type":"app","id":220,"name":"Half-Life 2","price":{"currency":"PLN","initial":4000,"final":1000}},
                  {"type":"app","id":323180,"name":"Soundtrack"},
                  {"type":"app","id":10,"name":"Other market","price":{"currency":"USD","initial":999,"final":999}},
                  {"type":"sub","id":11,"name":"Package","price":{"currency":"PLN","initial":999,"final":999}},
                  {"type":"bundle","id":12,"name":"Bundle","price":{"currency":"PLN","initial":999,"final":999}}
                ]}
                """);
        var offers = client.search("A+B & C?#", "PL");
        assertThat(offers).hasSize(2);
        var first = offers.getFirst();
        assertThat(first.key()).isEqualTo(new ListingKey("steam", "620", "PL"));
        assertThat(first.url()).isEqualTo(BASE + "/app/620/");
        assertThat(first.coverUrl()).isEqualTo("cover");
        assertThat(first.currentPrice()).isEqualTo(new BigDecimal("40.49"));
        assertThat(first.discountPercent()).isEqualByComparingTo("0");
        var discounted = offers.getLast();
        assertThat(discounted.regularPrice()).isEqualByComparingTo("40");
        assertThat(discounted.currentPrice()).isEqualByComparingTo("10");
        assertThat(discounted.discountPercent()).isEqualByComparingTo("75");
    }

    @Test
    void confirmsExactGameAndNormalizesYenFromHundredths() {
        json(DETAILS + "620&cc=jp&l=english&filters=basic,price_overview", """
                {"620":{"success":true,"data":{"type":"game","steam_appid":620,"name":"Portal 2",
                  "header_image":"header","website":"https://example.test/",
                  "price_overview":{"currency":"JPY","initial":140000,"final":140000,"final_formatted":"ignored"}}}}
                """);
        var offer = client.confirm("620", "JP").orElseThrow();
        assertThat(offer.title()).isEqualTo("Portal 2");
        assertThat(offer.url()).isEqualTo(BASE + "/app/620/");
        assertThat(offer.coverUrl()).isEqualTo("header");
        assertThat(offer.observation()).isEqualTo(new PriceObservation(new ListingKey("steam", "620", "JP"),
                "JPY", new BigDecimal("1400.00"), START.atOffset(ZoneOffset.UTC)));
    }

    @Test
    void doesNotConfirmWrongProductsCurrenciesOrMissingQuotes() {
        String body = """
                {"620":{"success":true,"data":{"type":"game","steam_appid":620,"name":"Portal 2",
                   "price_overview":{"currency":"PLN","initial":4049,"final":0}}}}
                """;
        json(CONFIRM, body.replace("game", "music"));
        json(CONFIRM, body.replace("game", "dlc"));
        json(CONFIRM, body.replace("price_overview", "missing"));
        json(CONFIRM, "{\"620\":{\"success\":false}}");
        json(CONFIRM, "{\"620\":{\"success\":true,\"data\":[]}}");
        json(CONFIRM, body.replace(":620", ":220"));
        json(CONFIRM, body.replace("PLN", "USD"));
        json(CONFIRM, body);
        for (int i = 0; i < 5; i++) {
            assertThat(client.confirm("620", "PL")).isEmpty();
        }
        for (int i = 0; i < 2; i++) {
            assertThat(catchThrowableOfType(Unavailable.class, () -> client.confirm("620", "PL")).status())
                    .isEqualTo(HttpStatus.BAD_GATEWAY);
        }
        assertThat(client.confirm("620", "PL").orElseThrow().observation().currentPrice()).isZero();
    }

    @Test
    void refreshesInBatchesByRequestedIdIgnoringInvalidMissingAndUnrequestedEntries() {
        json(DETAILS + "620,220,730&cc=pl&filters=price_overview", """
                {"730":{"success":true,"data":[]},
                 "220":{"success":true,"data":{"price_overview":{"currency":"PLN","initial":2000,"final":500}}},
                 "620":{"success":true,"data":{"price_overview":{"currency":"PLN","initial":4049,"final":4049}}},
                 "999":{"success":true,"data":{"price_overview":{"currency":"PLN","initial":999,"final":999}}}}
                """);
        json(DETAILS + "1,2,3&cc=pl&filters=price_overview", """
                {"1":{"success":true,"data":{"price_overview":{"currency":"PLN","initial":999,"final":"oops"}}},
                 "2":{"success":false},
                 "3":{"success":true,"data":{"price_overview":{"currency":"PLN","initial":999,"final":0}}}}
                """);
        json(DETAILS + "4,5&cc=pl&filters=price_overview", """
                {"5":{"success":true,"data":{"price_overview":{"currency":"USD","initial":999,"final":999}}}}
                """);
        var ids = new LinkedHashSet<>(List.of("620", "220", "730", "1", "2", "3", "4", "5"));
        var result = client.refresh(ids, "PL");
        var stats = metrics.drain().get("steam");
        assertThat(stats.requests()).isEqualTo(3);
        assertThat(stats.missingQuotes()).isEqualTo(5);
        assertThat(stats.currencyMismatches()).isOne();
        assertThat(result).extracting(p -> p.key().productId()).containsExactly("620", "220", "3");
        assertThat(result).extracting(PriceObservation::currentPrice)
                .containsExactly(new BigDecimal("40.49"), new BigDecimal("5.00"), new BigDecimal("0.00"));
    }

    @Test
    void respectsConfiguredBatchSize() {
        client = new SteamClient(http, clock, 1, 30, metrics);
        json(DETAILS + "620&cc=es&filters=price_overview", "{\"620\":{\"success\":false}}");
        json(DETAILS + "220&cc=es&filters=price_overview", """
                {"220":{"success":true,"data":{"price_overview":{"currency":"EUR","initial":969,"final":969}}}}
                """);
        var quotes = client.refresh(new LinkedHashSet<>(List.of("620", "220")), "ES");
        assertThat(quotes).singleElement().satisfies(quote -> {
            assertThat(quote.key()).isEqualTo(new ListingKey("steam", "220", "ES"));
            assertThat(quote.currentPrice()).isEqualByComparingTo("9.69");
        });
    }

    @Test
    void rejectsInvalidInputsBeforeSendingRequests() {
        for (String id : List.of("0", "-1", "01", "620,220", "4294967296", "1&cc=us")) {
            assertThatIllegalArgumentException().isThrownBy(() -> client.confirm(id, "PL"));
        }
        assertThatIllegalArgumentException().isThrownBy(() -> client.refresh(Set.of("1", "2?"), "JP"));
        assertThatIllegalArgumentException().isThrownBy(() -> client.search("Portal", "ZZ"));
        assertThat(client.refresh(Set.of(), "US")).isEmpty();
        assertThatIllegalArgumentException().isThrownBy(() -> new SteamClient(http, clock, 0, 30, metrics));
    }

    @Test
    void distinguishesNoResultsFromBadResponsesAndTimeouts() {
        json(SEARCH, "{\"total\":0,\"items\":[]}");
        json(SEARCH, "{}");
        json(SEARCH, "{broken");
        server.expect(requestTo(SEARCH)).andRespond(withStatus(HttpStatus.FOUND));
        server.expect(requestTo(SEARCH)).andRespond(withException(new HttpTimeoutException("timeout")));
        assertThat(client.search("Portal", "PL")).isEmpty();
        for (int i = 0; i < 3; i++) {
            assertThat(searchFailure().status()).isEqualTo(HttpStatus.BAD_GATEWAY);
        }
        assertThat(searchFailure().status()).isEqualTo(HttpStatus.GATEWAY_TIMEOUT);
    }

    @Test
    void rateLimitBlocksAllSteamOperationsUntilRetryAfter() {
        server.expect(requestTo(SEARCH)).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, "90"));
        json(REFRESH, "{\"620\":{\"success\":false}}");
        var failure = searchFailure();
        assertThat(failure.status()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(failure.retryAt()).isEqualTo(START.plusSeconds(90));
        when(clock.instant()).thenReturn(START.plusSeconds(89));
        assertThat(catchThrowableOfType(Unavailable.class, () -> client.confirm("620", "PL")).retryAt())
                .isEqualTo(failure.retryAt());
        when(clock.instant()).thenReturn(START.plusSeconds(90));
        assertThat(client.refresh(Set.of("620"), "PL")).isEmpty();
        var stats = metrics.drain().get("steam");
        assertThat(stats.requests()).isEqualTo(2);
        assertThat(stats.failures()).isOne();
        assertThat(stats.throttled()).isOne();
        assertThat(stats.blocked()).isOne();
        assertThat(stats.maxMs()).isGreaterThanOrEqualTo(stats.meanMs());
        assertThat(metrics.drain().get("steam").requests()).isZero();
    }

    @Test
    void preservesHttpDateCooldown() {
        server.expect(requestTo(SEARCH)).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, "Wed, 16 Dec 2026 12:01:00 GMT"));
        assertThat(searchFailure().retryAt()).isEqualTo(START.plusSeconds(60));
    }

    @ParameterizedTest
    @ValueSource(strings = {"invalid", "-1", "99999999999999999999"})
    void fallsBackToShortCooldownForInvalidRetryAfter(String value) {
        server.expect(requestTo(SEARCH)).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, value));
        assertThat(searchFailure().retryAt()).isEqualTo(START.plusSeconds(30));
    }

    @Test
    void limitsTheRollingRequestBudgetWithoutSleepingOrSharingAcrossClients() {
        client = new SteamClient(http, clock, 1, 1, metrics);
        json(SEARCH, "{\"items\":[]}");
        json(SEARCH, "{\"items\":[]}");
        json(SEARCH, "{\"items\":[]}");
        client.search("Portal", "PL");
        assertThat(searchFailure().retryAt()).isEqualTo(START.plusSeconds(60));
        new SteamClient(http, clock, 1, 1, metrics).search("Portal", "PL");
        when(clock.instant()).thenReturn(START.plusSeconds(60));
        client.search("Portal", "PL");
    }

    private Unavailable searchFailure() {
        return catchThrowableOfType(Unavailable.class, () -> client.search("Portal", "PL"));
    }

    private void json(String uri, String body) {
        server.expect(requestTo(uri)).andExpect(headerDoesNotExist(HttpHeaders.COOKIE))
                .andExpect(headerDoesNotExist(HttpHeaders.AUTHORIZATION))
                .andRespond(withSuccess(body, MediaType.APPLICATION_JSON));
    }
}
