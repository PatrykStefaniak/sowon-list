package com.patryk.sowon_list.cheapshark;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.UriBuilder;
import org.springframework.web.util.UriUtils;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.patryk.sowon_list.pricing.ConfirmedOffer;
import com.patryk.sowon_list.pricing.ListingKey;
import com.patryk.sowon_list.pricing.PriceObservation;

@Component
public class CheapSharkClient {
    public static final String STORE_ID_PREFIX = "cheapshark:";
    public static final String REGION = "US";
    public static final String CURRENCY = "USD";

    private static final ParameterizedTypeReference<List<Shop>> SHOPS = new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<List<Deal>> DEALS = new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<DealDetails> DEAL_DETAILS = new ParameterizedTypeReference<>() {};
    private static final long LAST_SUPPORTED_RELEASE_SECOND = Instant.parse("9999-12-31T23:59:59Z").getEpochSecond();
    private static final Duration DEFAULT_BACKOFF = Duration.ofSeconds(30);
    // CheapShark treats upperPrice=50 as no limit. Apply the exact cap locally too.
    private static final BigDecimal UNLIMITED_PRICE = BigDecimal.valueOf(50);

    private final RestClient http;
    private final Clock clock;
    private final AtomicReference<Instant> blockedUntil = new AtomicReference<>(Instant.MIN);

    @Autowired
    CheapSharkClient(@Value("${sowon.cheapshark.base-url}") String baseUrl) {
        this(createHttpClient(baseUrl), Clock.systemUTC());
    }

    CheapSharkClient(RestClient http, Clock clock) {
        this.http = http;
        this.clock = clock;
    }

    private static RestClient createHttpClient(String baseUrl) {
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(2));
        factory.setReadTimeout(Duration.ofSeconds(5));
        return RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(factory)
                .defaultHeader(HttpHeaders.USER_AGENT, "SowonList/1.0 (wishlist app)")
                .defaultHeader(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE)
                .build();
    }

    List<Shop> fetchActiveStores() {
        List<Shop> stores = get(http.get().uri(uri -> uri.path("/stores").build()), SHOPS);
        if (stores.stream().anyMatch(store -> store == null || !store.isValid())
                || stores.stream().map(Shop::storeID).distinct().count() != stores.size()) {
            throw new UnavailableException(HttpStatus.BAD_GATEWAY, null, null);
        }
        return stores.stream().filter(store -> store.isActive() == 1).toList();
    }

    public List<Deal> searchDeals(String title, List<String> providerIds, BigDecimal maxPrice) {
        List<Deal> deals = get(http.get().uri(uri -> dealsUri(uri, providerIds, maxPrice)
                .build(Map.of("title", title))), DEALS);
        if (deals.stream().anyMatch(deal -> deal == null || !deal.isValid()
                || (!providerIds.isEmpty() && !providerIds.contains(deal.storeID())))) {
            throw new UnavailableException(HttpStatus.BAD_GATEWAY, null, null);
        }
        return deals.stream()
                .filter(deal -> maxPrice == null || deal.salePrice().compareTo(maxPrice) <= 0)
                .toList();
    }

    public DealOffer lookupDeal(String decodedDealId) {
        DealDetails details = get(http.get().uri(uri -> uri.path("/deals")
                .queryParam("id", "{dealId}").build(Map.of("dealId", decodedDealId))), DEAL_DETAILS, true);
        if (details.gameInfo() == null || !details.gameInfo().isValid()) {
            throw new UnavailableException(HttpStatus.BAD_GATEWAY, null, null);
        }
        return details.gameInfo();
    }

    public static String redirectUrl(String decodedDealId) {
        return "https://www.cheapshark.com/redirect?dealID=" + UriUtils.encode(decodedDealId, StandardCharsets.UTF_8);
    }

    private static UriBuilder dealsUri(UriBuilder uri, List<String> providerIds, BigDecimal maxPrice) {
        uri.path("/deals")
                .queryParam("title", "{title}")
                .queryParam("pageSize", 60)
                .queryParam("sortBy", "Price");
        if (!providerIds.isEmpty()) {
            uri.queryParam("storeID", String.join(",", providerIds));
        }
        if (maxPrice != null) {
            BigDecimal upstreamLimit = maxPrice.setScale(0, RoundingMode.CEILING);
            if (upstreamLimit.signum() > 0 && upstreamLimit.compareTo(UNLIMITED_PRICE) < 0) {
                uri.queryParam("upperPrice", upstreamLimit);
            }
        }
        return uri;
    }

    private <T> T get(RestClient.RequestHeadersSpec<?> request, ParameterizedTypeReference<T> type) {
        return get(request, type, false);
    }

    private <T> T get(RestClient.RequestHeadersSpec<?> request, ParameterizedTypeReference<T> type,
            boolean dealLookup) {
        Instant retryAt = blockedUntil.get();
        if (clock.instant().isBefore(retryAt)) {
            throw new UnavailableException(HttpStatus.SERVICE_UNAVAILABLE, retryAt, null);
        }
        try {
            T body = request.retrieve().body(type);
            if (body == null) {
                throw new UnavailableException(HttpStatus.BAD_GATEWAY, null, null);
            }
            return body;
        } catch (RestClientResponseException failure) {
            if (dealLookup && failure.getStatusCode().value() == 404) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "CheapShark deal not found.");
            }
            if (failure.getStatusCode().value() == 429) {
                HttpHeaders headers = failure.getResponseHeaders();
                String retryAfter = headers == null ? null : headers.getFirst(HttpHeaders.RETRY_AFTER);
                Instant nextAttempt = clock.instant().plus(readRetryDelay(retryAfter));
                retryAt = blockedUntil.accumulateAndGet(nextAttempt,
                        (previous, next) -> previous.isAfter(next) ? previous : next);
                throw new UnavailableException(HttpStatus.SERVICE_UNAVAILABLE, retryAt, failure);
            }
            throw new UnavailableException(HttpStatus.BAD_GATEWAY, null, failure);
        } catch (ResourceAccessException failure) {
            HttpStatus status = NestedExceptionUtils.getMostSpecificCause(failure) instanceof SocketTimeoutException
                    ? HttpStatus.GATEWAY_TIMEOUT : HttpStatus.BAD_GATEWAY;
            throw new UnavailableException(status, null, failure);
        } catch (RestClientException failure) {
            throw new UnavailableException(HttpStatus.BAD_GATEWAY, null, failure);
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record DealDetails(DealOffer gameInfo) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record DealOffer(String storeID, String gameID, String name, BigDecimal salePrice, String thumb,
            Long releaseDate) {
        boolean isValid() {
            return isProviderId(storeID) && isProviderId(gameID) && name != null && !name.isBlank()
                    && PriceObservation.isValidPrice(salePrice);
        }

        public ConfirmedOffer confirmed(String decodedDealId, OffsetDateTime checkedAt) {
            var key = new ListingKey(STORE_ID_PREFIX + storeID, gameID, REGION);
            var observation = new PriceObservation(key, CURRENCY, salePrice, checkedAt);
            LocalDate released = releaseDate != null && releaseDate > 0 && releaseDate <= LAST_SUPPORTED_RELEASE_SECOND
                    ? Instant.ofEpochSecond(releaseDate).atOffset(ZoneOffset.UTC).toLocalDate()
                    : null;
            return new ConfirmedOffer(observation, redirectUrl(decodedDealId), name, thumb, released);
        }
    }

    private static Duration readRetryDelay(String retryAfter) {
        if (retryAfter != null) {
            try {
                // CheapShark documents Retry-After as a delay in seconds.
                int seconds = Integer.parseInt(retryAfter.strip());
                if (seconds >= 0) {
                    return Duration.ofSeconds(seconds);
                }
            } catch (NumberFormatException ignored) {
                // Fall back to a short cooldown if the header is unusable.
            }
        }
        return DEFAULT_BACKOFF;
    }

    private static boolean isProviderId(String value) {
        return value != null && value.matches("[0-9]+");
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Shop(String storeID, String storeName, Integer isActive) {
        boolean isValid() {
            return isProviderId(storeID) && storeName != null && !storeName.isBlank()
                    && isActive != null && (isActive == 0 || isActive == 1);
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Deal(String dealID, String gameID, String title, String storeID, BigDecimal salePrice,
            BigDecimal normalPrice, BigDecimal savings, String thumb, String steamRatingText) {
        boolean isValid() {
            return dealID != null && !dealID.isBlank() && isProviderId(gameID)
                    && title != null && !title.isBlank() && isProviderId(storeID)
                    && salePrice != null && salePrice.signum() >= 0
                    && normalPrice != null && normalPrice.signum() >= 0 && savings != null;
        }
    }

    public static final class UnavailableException extends RuntimeException {
        private final HttpStatus status;
        private final Instant retryAt;

        UnavailableException(HttpStatus status, Instant retryAt, Throwable cause) {
            super("CheapShark is unavailable right now.", cause);
            this.status = status;
            this.retryAt = retryAt;
        }

        public HttpStatus status() {
            return status;
        }

        public Long retryAfterSeconds(Instant now) {
            if (retryAt == null) {
                return null;
            }
            Duration remaining = Duration.between(now, retryAt);
            return remaining.isNegative() ? 0L : remaining.toSeconds() + (remaining.getNano() == 0 ? 0 : 1);
        }
    }
}
