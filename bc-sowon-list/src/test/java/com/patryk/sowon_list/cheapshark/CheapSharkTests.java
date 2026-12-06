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

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import com.patryk.sowon_list.cheapshark.CheapSharkCatalog.Status;
import com.patryk.sowon_list.cheapshark.CheapSharkClient.UnavailableException;

class CheapSharkTests {
    private static final String BASE_URL = "https://cheapshark.example/api/1.0";
    private static final String DEAL_QUERY = BASE_URL + "/deals?title=Example&pageSize=60&sortBy=Price";
    private static final Instant START = Instant.parse("2026-01-01T00:00:00Z");

    private final Clock clock = mock(Clock.class);
    private MockRestServiceServer http;
    private CheapSharkClient client;
    private CheapSharkCatalog catalog;

    @BeforeEach
    void setUp() {
        when(clock.instant()).thenReturn(START);
        RestClient.Builder builder = RestClient.builder().baseUrl(BASE_URL);
        http = MockRestServiceServer.bindTo(builder).build();
        client = new CheapSharkClient(builder.build(), clock);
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
        assertThat(catalog.resolveProviderIds(List.of("cheapshark:1"))).containsExactly("1");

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
}
