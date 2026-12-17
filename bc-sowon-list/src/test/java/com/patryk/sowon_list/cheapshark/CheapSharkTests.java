package com.patryk.sowon_list.cheapshark;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import java.net.SocketTimeoutException;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Set;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import com.patryk.sowon_list.cheapshark.CheapSharkCatalog.Status;
import com.patryk.sowon_list.cheapshark.CheapSharkClient.UnavailableException;
import com.patryk.sowon_list.pricing.ListingKey;
import com.patryk.sowon_list.pricing.PricingMetrics;

class CheapSharkTests {
    private static final String BASE_URL = "https://cheapshark.example/api/1.0";
    private static final String DEAL_QUERY = BASE_URL + "/deals?title=Example&pageSize=60&sortBy=Price";
    private static final Instant START = Instant.parse("2026-01-01T00:00:00Z");

    private final Clock clock = mock(Clock.class);
    private MockRestServiceServer http;
    private CheapSharkClient client;
    private final PricingMetrics metrics = new PricingMetrics();
    private CheapSharkCatalog catalog;

    @BeforeEach
    void setUp() {
        when(clock.instant()).thenReturn(START);
        RestClient.Builder builder = RestClient.builder().baseUrl(BASE_URL);
        http = MockRestServiceServer.bindTo(builder).build();
        client = new CheapSharkClient(builder.build(), clock, metrics);
        catalog = new CheapSharkCatalog(client, clock);
    }

    @Test
    void cachesTheStoreListAndUsesItDuringAnOutageOnlyWhileStillUsable() {
        http.expect(requestTo(BASE_URL + "/stores")).andRespond(withSuccess("""
                [{"storeID":"1","storeName":"Steam","isActive":1}]
                """, MediaType.APPLICATION_JSON));
        http.expect(requestTo(BASE_URL + "/stores")).andRespond(withStatus(HttpStatus.BAD_GATEWAY));
        http.expect(requestTo(BASE_URL + "/stores")).andRespond(withStatus(HttpStatus.BAD_GATEWAY));

        assertThat(catalog.snapshot().status()).isEqualTo(Status.FRESH);
        assertThat(catalog.snapshot().stores()).extracting(CheapSharkCatalog.StoreEntry::id)
                .containsExactly("cheapshark:1");

        when(clock.instant()).thenReturn(START.plusSeconds(900));
        assertThat(catalog.snapshot().status()).isEqualTo(Status.STALE);
        assertThat(catalog.snapshot().stores()).extracting(CheapSharkCatalog.StoreEntry::id)
                .containsExactly("cheapshark:1");

        when(clock.instant()).thenReturn(START.plusSeconds(86400));
        assertThat(catalog.snapshot().status()).isEqualTo(Status.UNAVAILABLE);
        assertThat(catalog.snapshot().stores()).isEmpty();
        http.verify();
    }

    @Test
    void distinguishesAMalformedCatalogFromAnEmptyCatalog() {
        http.expect(requestTo(BASE_URL + "/stores"))
                .andRespond(withSuccess("[{}]", MediaType.APPLICATION_JSON));
        http.expect(requestTo(BASE_URL + "/stores"))
                .andRespond(withSuccess("[]", MediaType.APPLICATION_JSON));

        assertThat(catalog.snapshot().status()).isEqualTo(Status.UNAVAILABLE);
        when(clock.instant()).thenReturn(START.plusSeconds(30));
        assertThat(catalog.snapshot().status()).isEqualTo(Status.FRESH);
        assertThat(catalog.snapshot().stores()).isEmpty();
        http.verify();
    }

    @Test
    void honorsTheServersRateLimitAcrossBothRequestsUntilRetryAfter() {
        http.expect(requestTo(DEAL_QUERY)).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, "60"));
        http.expect(requestTo(BASE_URL + "/stores"))
                .andRespond(withSuccess("[]", MediaType.APPLICATION_JSON));

        UnavailableException failure = catchThrowableOfType(UnavailableException.class,
                () -> client.searchDeals("Example", List.of(), null));
        assertThat(failure.status()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(failure.retryAfterSeconds(START)).isEqualTo(60);
        assertThat(catalog.snapshot().status()).isEqualTo(Status.UNAVAILABLE);

        when(clock.instant()).thenReturn(START.plusSeconds(60));
        assertThat(catalog.snapshot().status()).isEqualTo(Status.FRESH);
        http.verify();
    }

    @Test
    void returnsExplicitFailuresForTimeoutsAndMalformedDeals() {
        http.expect(requestTo(DEAL_QUERY)).andRespond(withException(new SocketTimeoutException()));
        http.expect(requestTo(DEAL_QUERY)).andRespond(withSuccess("[invalid-json]", MediaType.APPLICATION_JSON));

        UnavailableException timeout = catchThrowableOfType(UnavailableException.class,
                () -> client.searchDeals("Example", List.of(), null));
        UnavailableException malformed = catchThrowableOfType(UnavailableException.class,
                () -> client.searchDeals("Example", List.of(), null));
        assertThat(timeout.status()).isEqualTo(HttpStatus.GATEWAY_TIMEOUT);
        assertThat(malformed.status()).isEqualTo(HttpStatus.BAD_GATEWAY);
        http.verify();
    }

    @Test
    void looksUpDistinctGamesAndOnlyReturnsUnambiguousWatchedSellerQuotes() {
        http.expect(requestTo(BASE_URL + "/games?ids=128,612")).andRespond(withSuccess("""
                {
                  "612":{"deals":[
                    {"storeID":"15","dealID":"Ab%2B%2F%3D","price":"2.49","retailPrice":"19.99"},
                    {"storeID":"21","dealID":"free","price":"0.00"},
                    {"storeID":"23","dealID":"unused","price":"1.00"}
                  ]},
                  "128":{"deals":[
                    {"storeID":"15","dealID":"a","price":"1.00"},
                    {"storeID":"15","dealID":"b","price":"1.50"},
                    {"storeID":"21","dealID":"bad%","price":"2.00"},
                    {"storeID":"23","dealID":"c","price":"1.999"},
                    {"storeID":"27","dealID":"d","price":"unknown"}
                  ]},
                  "999":{"deals":[{"storeID":"15","dealID":"other","price":"1.99"}]}
                }
                """, MediaType.APPLICATION_JSON));
        var first = new ListingKey("cheapshark:15", "612", "US");
        var second = new ListingKey("cheapshark:21", "612", "US");
        var quotes = client.lookupGames(Set.of(first, second, new ListingKey("cheapshark:15", "128", "US"),
                new ListingKey("cheapshark:21", "128", "US"), new ListingKey("cheapshark:23", "128", "US"),
                new ListingKey("cheapshark:27", "128", "US")));
        assertThat(quotes).containsOnlyKeys(first, second);
        assertThat(quotes.get(first).price().currentPrice()).isEqualByComparingTo("2.49");
        assertThat(quotes.get(first).price().currency()).isEqualTo("USD");
        assertThat(quotes.get(first).url()).isEqualTo("https://www.cheapshark.com/redirect?dealID=Ab%2B%2F%3D");
        assertThat(quotes.get(second).price().currentPrice()).isZero();
        var stats = metrics.drain().get("cheapshark");
        assertThat(stats.requests()).isOne();
        assertThat(stats.missingQuotes()).isEqualTo(4);
        http.verify();
    }

    @Test
    void gameLookupSharesRateLimitWithInteractiveRequests() {
        http.expect(requestTo(BASE_URL + "/games?ids=612")).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, "900"));
        var key = new ListingKey("cheapshark:15", "612", "US");
        assertThat(catchThrowableOfType(UnavailableException.class, () -> client.lookupGames(Set.of(key)))
                .retryAt()).isEqualTo(START.plusSeconds(900));
        assertThat(catchThrowableOfType(UnavailableException.class, () -> client.lookupDeal("example"))
                .retryAt()).isEqualTo(START.plusSeconds(900));
        var stats = metrics.drain().get("cheapshark");
        assertThat(stats.requests()).isOne();
        assertThat(stats.throttled()).isOne();
        assertThat(stats.blocked()).isOne();
        http.verify();
    }

    @Test
    void looksUpADealWithItsIdEncodedOnceAndDistinguishesMissingOffers() {
        http.expect(requestTo(BASE_URL + "/deals?id=Ab%2B%2F%3D")).andRespond(withSuccess("""
                {"gameInfo":{"storeID":"2","gameID":"42","name":"Example","salePrice":"9.99","steamAppID":"620"}}
                """, MediaType.APPLICATION_JSON));
        http.expect(requestTo(BASE_URL + "/deals?id=missing")).andRespond(withStatus(HttpStatus.NOT_FOUND));
        http.expect(requestTo(BASE_URL + "/deals?id=bad")).andRespond(withSuccess("""
                {"gameInfo":{"storeID":"2","gameID":"42","name":"Example","salePrice":"1.999"}}
                """, MediaType.APPLICATION_JSON));

        assertThat(client.lookupDeal("Ab+/=").gameID()).isEqualTo("42");
        assertThat(CheapSharkClient.redirectUrl("Ab+/=")).endsWith("dealID=Ab%2B%2F%3D");
        assertThat(catchThrowableOfType(ResponseStatusException.class, () -> client.lookupDeal("missing"))
                .getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(catchThrowableOfType(UnavailableException.class, () -> client.lookupDeal("bad")).status())
                .isEqualTo(HttpStatus.BAD_GATEWAY);
        http.verify();
    }
}
