package com.patryk.sowon_list.gog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.headerDoesNotExist;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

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

import com.patryk.sowon_list.pricing.ListingKey;
import com.patryk.sowon_list.pricing.PriceObservation;
import com.patryk.sowon_list.pricing.PricingMetrics;
import com.patryk.sowon_list.pricing.RegionalStores;
import com.patryk.sowon_list.pricing.StorefrontHttp;
import com.patryk.sowon_list.pricing.StorefrontHttp.Unavailable;

class GogClientTests {
    private static final String BASE = "2093619782";
    private static final String ULTIMATE = "1274966284";
    private static final String PRODUCT = "https://api.gog.com/products/" + BASE;
    private static final String PRICES = PRODUCT + "/prices?countryCode=PL";
    private static final String SEARCH = "https://catalog.gog.com/v1/catalog?limit=8&query=Cyberpunk%202077"
            + "&countryCode=PL&currencyCode=PLN&locale=en-US";
    private static final String CARD = "https://www.gog.com/game/cyberpunk_2077";
    private static final String METADATA = """
            {"id":2093619782,"title":"Cyberpunk 2077","release_date":"2020-12-10T00:54:00+0100",
             "images":{"logo2x":"//images-1.gog-statics.com/logo.jpg"},
             "links":{"product_card":"https://www.gog.com/game/cyberpunk_2077",
                      "purchase_link":"https://www.gog.com/en/checkout/manual/cyberpunk_2077"}}
            """;
    private static final String PLN = """
            {"currency":{"code":"PLN"},"basePrice":"19900 PLN","finalPrice":"5969 PLN"}
            """;
    private static final String USD = """
            {"currency":{"code":"USD"},"basePrice":"5035 USD","finalPrice":"1509 USD"}
            """;
    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-12-16T12:00:00Z"), ZoneOffset.UTC);
    private MockRestServiceServer server;
    private GogClient client;
    private final PricingMetrics metrics = new PricingMetrics();

    @BeforeEach
    void setUp() {
        var builder = StorefrontHttp.clientBuilder();
        server = MockRestServiceServer.bindTo(builder).build();
        client = new GogClient(builder.build(), CLOCK, 30, metrics);
    }

    @AfterEach
    void verifyRequests() {
        server.verify();
    }

    @Test
    void registersOnlyWhenExplicitlyEnabled() {
        var context = new ApplicationContextRunner()
                .withUserConfiguration(GogClient.class, RegionalStores.class, PricingMetrics.class);
        context.run(app -> assertThat(app.getBean(RegionalStores.class).adapter("gog", "PL")).isEmpty());
        context.withPropertyValues("sowon.gog.enabled=true").run(app ->
                assertThat(app.getBean(RegionalStores.class).adapter("gog", "PL")).contains(app.getBean(GogClient.class)));
    }

    @Test
    void keepsEditionsSeparateAndConfirmsTheSelectedPackByIdAndCurrency() {
        json(SEARCH, """
                {"products":[
                  {"id":1274966284,"title":"Cyberpunk 2077: Ultimate Edition","productType":"pack",
                   "storeLink":"https://www.gog.com/en/game/cyberpunk_2077_ultimate_edition",
                   "price":{"finalMoney":{"amount":"103.99","currency":"PLN"},
                            "baseMoney":{"amount":"259.99","currency":"PLN"}}},
                  {"id":"2093619782","title":"Cyberpunk 2077","productType":"pack",
                   "coverVertical":"https://images.gog-statics.com/cover.jpg",
                   "storeLink":"https://www.gog.com/en/game/cyberpunk_2077",
                   "price":{"finalMoney":{"amount":"59.69","currency":"PLN"},
                            "baseMoney":{"amount":"199.00","currency":"PLN"}}}]}
                """);
        json(PRODUCT, METADATA);
        json(PRICES, prices(USD, PLN, """
                {"currency":{"code":"EUR"},"basePrice":"4595 EUR","finalPrice":"1379 EUR"}
                """));

        var results = client.search("Cyberpunk 2077", "PL");
        assertThat(results).extracting(p -> p.key().productId()).containsExactly(ULTIMATE, BASE);
        var base = results.getLast();
        assertThat(base.coverUrl()).isEqualTo("https://images.gog-statics.com/cover.jpg");
        assertThat(base.regularPrice()).isEqualByComparingTo("199");
        assertThat(base.currentPrice()).isEqualByComparingTo("59.69");
        assertThat(base.discountPercent()).isEqualByComparingTo("70");
        var confirmed = client.confirm(base.key().productId(), "PL").orElseThrow();
        assertThat(confirmed.observation()).isEqualTo(new PriceObservation(new ListingKey("gog", BASE, "PL"),
                "PLN", base.currentPrice(), CLOCK.instant().atOffset(ZoneOffset.UTC)));
        assertThat(confirmed.url()).isEqualTo(CARD);
        assertThat(confirmed.title()).isEqualTo("Cyberpunk 2077");
        assertThat(confirmed.coverUrl()).isEqualTo("https://images-1.gog-statics.com/logo.jpg");
        assertThat(confirmed.releaseDate()).isEqualTo("2020-12-10");
    }

    @Test
    void escapesQueriesAndSkipsInvalidCatalogEntriesWithoutDroppingFreeGamesOrLargeIds() {
        String free = """
                {"id":3100000000,"title":"A+B & C","storeLink":"https://www.gog.com/en/game/example",
                 "price":{"finalMoney":{"amount":"0.00","currency":"PLN"},
                          "baseMoney":{"amount":"0.00","currency":"PLN"}}}
                """;
        json(SEARCH.replace("Cyberpunk%202077", "A%2BB%20%26%20C"), "{\"products\":[" + String.join(",",
                free.replace("PLN", "USD"), free.replace("0.00", "1.111"), free.replace("/game/", "/checkout/"),
                free.replace("3100000000", "1.5"), free) + "]}");
        assertThat(client.search("A+B & C", "PL")).singleElement().satisfies(offer -> {
            assertThat(offer.key().productId()).isEqualTo("3100000000");
            assertThat(offer.currentPrice()).isZero();
            assertThat(offer.discountPercent()).isZero();
        });
    }

    @Test
    void refreshesOnlyPricesAndOmitsMissingQuotesWithoutInventingZero() {
        json(PRICES, prices(USD));
        json(PRICES.replace(BASE, ULTIMATE), prices(PLN.replace("5969 PLN", "0 PLN")));
        var results = client.refresh(new LinkedHashSet<>(List.of(BASE, ULTIMATE)), "PL");
        var stats = metrics.drain().get("gog");
        assertThat(stats.requests()).isEqualTo(2);
        assertThat(stats.missingQuotes()).isOne();
        assertThat(stats.currencyMismatches()).isOne();
        assertThat(results).singleElement().satisfies(quote -> {
            assertThat(quote.key()).isEqualTo(new ListingKey("gog", ULTIMATE, "PL"));
            assertThat(quote.currentPrice()).isZero();
        });
    }

    @Test
    void scalesYenOnlyOnTheByIdEndpoint() {
        json(SEARCH.replace("PL&currencyCode=PLN", "JP&currencyCode=JPY"), """
                {"products":[{"id":"2093619782","title":"Cyberpunk 2077",
                  "storeLink":"https://www.gog.com/en/game/cyberpunk_2077",
                  "price":{"finalMoney":{"amount":"2630","currency":"JPY"},
                           "baseMoney":{"amount":"8778","currency":"JPY"}}}]}
                """);
        json(PRODUCT + "/prices?countryCode=JP", prices(USD, """
                {"currency":{"code":"JPY"},"basePrice":"877800 JPY","finalPrice":"263000 JPY"}
                """));
        var result = client.search("Cyberpunk 2077", "JP").getFirst();
        assertThat(result.currentPrice()).isEqualByComparingTo("2630");
        assertThat(client.refresh(Set.of(BASE), "JP").getFirst().currentPrice()).isEqualTo(result.currentPrice());
    }

    @ParameterizedTest
    @ValueSource(strings = {"http://www.gog.com/game/test", "https://www.gog.com.evil.test/game/test",
            "https://www.gog.com@evil.test/game/test", "https://www.gog.com/en/checkout/manual/test",
            "https://www.gog.com/game/../checkout", "https://www.gog.com/game/%2e%2e", ""})
    void rejectsNonListingUrlsBeforePriceLookup(String url) {
        json(PRODUCT, METADATA.replace(CARD, url));
        assertBadConfirmation();
    }

    @Test
    void rejectsWrongProductAndConflictingPrices() {
        json(PRODUCT, METADATA.replace(BASE, ULTIMATE));
        json(PRODUCT, METADATA);
        json(PRICES, prices(PLN, PLN.replace("5969", "6000")));
        json(PRODUCT, METADATA);
        json(PRICES, """
                {"_links":{"product":{"href":"https://api.gog.com/products/1"}},
                 "_embedded":{"prices":[%s]}}
                """.formatted(PLN));
        assertBadConfirmation();
        assertBadConfirmation();
        assertBadConfirmation();
    }

    @ParameterizedTest
    @ValueSource(strings = {"5969 EUR", "59.69 PLN", "5969", "-1 PLN", "10000000000 PLN", "invalid"})
    void rejectsMalformedByIdMoney(String amount) {
        json(PRODUCT, METADATA);
        json(PRICES, prices(PLN.replace("5969 PLN", amount)));
        assertBadConfirmation();
        assertThat(metrics.drain().get("gog").currencyMismatches()).isEqualTo(amount.endsWith("EUR") ? 1 : 0);
    }

    @Test
    void distinguishesMissingProductsAndMissingCurrencyFromUpstreamFailure() {
        server.expect(requestTo(PRODUCT)).andRespond(withStatus(HttpStatus.NOT_FOUND));
        json(PRODUCT, METADATA);
        json(PRICES, prices(USD));
        server.expect(requestTo(PRODUCT)).andRespond(withStatus(HttpStatus.BAD_GATEWAY));
        assertThat(client.confirm(BASE, "PL")).isEmpty();
        assertThat(client.confirm(BASE, "PL")).isEmpty();
        assertBadConfirmation();
    }

    @Test
    void sharesRateLimitsBetweenCatalogAndProductHosts() {
        server.expect(requestTo(SEARCH)).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, "120"));
        var failed = catchThrowableOfType(Unavailable.class, () -> client.search("Cyberpunk 2077", "PL"));
        assertThat(failed.status()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(failed.retryAt()).isEqualTo(CLOCK.instant().plusSeconds(120));
        assertThat(catchThrowableOfType(Unavailable.class, () -> client.confirm(BASE, "PL")).retryAt())
                .isEqualTo(failed.retryAt());
    }

    @Test
    void rejectsInvalidInputsBeforeAnyNetworkCall() {
        assertThatIllegalArgumentException().isThrownBy(() -> client.confirm("1?countryCode=US", "PL"));
        assertThatIllegalArgumentException().isThrownBy(() -> client.confirm(BASE, "ZZ"));
        assertThatIllegalArgumentException().isThrownBy(() -> client.refresh(Set.of(BASE, "../1"), "PL"));
        assertThat(client.refresh(Set.of(), "PL")).isEmpty();
    }

    private void assertBadConfirmation() {
        assertThat(catchThrowableOfType(Unavailable.class, () -> client.confirm(BASE, "PL")).status())
                .isEqualTo(HttpStatus.BAD_GATEWAY);
    }

    private static String prices(String... entries) {
        return "{\"_embedded\":{\"prices\":[" + String.join(",", entries) + "]}}";
    }

    private void json(String uri, String body) {
        server.expect(requestTo(uri)).andExpect(headerDoesNotExist(HttpHeaders.COOKIE))
                .andExpect(headerDoesNotExist(HttpHeaders.AUTHORIZATION))
                .andRespond(withSuccess(body, MediaType.APPLICATION_JSON));
    }
}
