package com.patryk.sowon_list.pricing;

import java.net.SocketTimeoutException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpTimeoutException;
import java.time.Clock;
import java.time.DateTimeException;
import java.time.Duration;
import java.time.Instant;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Optional;

import org.springframework.core.NestedExceptionUtils;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import tools.jackson.databind.JsonNode;

/** One instance per store, shared by search, confirmation and background refresh. */
public final class StorefrontHttp {
    private final RestClient client;
    private final Clock clock;
    private final int requestsPerMinute;
    private final PricingMetrics.Counters metrics;
    private final Deque<Instant> requests = new ArrayDeque<>();
    private Instant retryAt = Instant.MIN;

    public StorefrontHttp(RestClient client, Clock clock, int requestsPerMinute, PricingMetrics.Counters metrics) {
        if (requestsPerMinute < 1) {
            throw new IllegalArgumentException("Expected a positive storefront request budget.");
        }
        this.client = client;
        this.clock = clock;
        this.requestsPerMinute = requestsPerMinute;
        this.metrics = metrics;
    }

    public static RestClient.Builder clientBuilder() {
        var http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2))
                .followRedirects(HttpClient.Redirect.NEVER).build();
        var factory = new JdkClientHttpRequestFactory(http);
        factory.setReadTimeout(Duration.ofSeconds(5));
        return RestClient.builder().requestFactory(factory)
                .defaultHeader(HttpHeaders.USER_AGENT, "SowonList/1.0 (wishlist app)")
                .defaultHeader(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE);
    }

    public JsonNode get(URI uri) {
        return find(uri).orElseThrow(StorefrontHttp::badResponse);
    }

    /** For individual product lookups only: distinguish HTTP 404 from an upstream failure. */
    public Optional<JsonNode> find(URI uri) {
        reserveRequest();
        try {
            return metrics.request(() -> {
                JsonNode body = client.get().uri(uri).retrieve()
                        .onStatus(status -> status.is3xxRedirection(), (request, response) -> {
                            throw badResponse();
                        }).body(JsonNode.class);
                if (body == null || body.isNull()) {
                    throw badResponse();
                }
                return Optional.of(body);
            });
        } catch (RestClientResponseException failure) {
            if (failure.getStatusCode().value() == 404) {
                return Optional.empty();
            }
            if (failure.getStatusCode().value() == 429) {
                HttpHeaders headers = failure.getResponseHeaders();
                throw cooldown(headers == null ? null : headers.getFirst(HttpHeaders.RETRY_AFTER), failure);
            }
            throw new Unavailable(HttpStatus.BAD_GATEWAY, null, failure);
        } catch (ResourceAccessException failure) {
            Throwable cause = NestedExceptionUtils.getMostSpecificCause(failure);
            boolean timeout = cause instanceof SocketTimeoutException || cause instanceof HttpTimeoutException;
            throw new Unavailable(timeout ? HttpStatus.GATEWAY_TIMEOUT : HttpStatus.BAD_GATEWAY, null, failure);
        } catch (RestClientException failure) {
            throw new Unavailable(HttpStatus.BAD_GATEWAY, null, failure);
        }
    }

    // Only the budget is synchronized; never hold a lock over network I/O.
    private synchronized void reserveRequest() {
        Instant now = clock.instant();
        while (!requests.isEmpty() && !requests.getFirst().isAfter(now.minusSeconds(60))) {
            requests.removeFirst();
        }
        if (requests.size() >= requestsPerMinute) {
            retryAt = later(retryAt, requests.getFirst().plusSeconds(60));
        }
        if (now.isBefore(retryAt)) {
            metrics.blocked();
            throw new Unavailable(HttpStatus.SERVICE_UNAVAILABLE, retryAt, null);
        }
        requests.addLast(now);
    }

    private synchronized Unavailable cooldown(String header, Throwable failure) {
        retryAt = later(retryAt, retryTime(header, clock.instant()));
        return new Unavailable(HttpStatus.SERVICE_UNAVAILABLE, retryAt, failure);
    }

    private static Instant later(Instant a, Instant b) {
        return a.isAfter(b) ? a : b;
    }

    private static Instant retryTime(String header, Instant now) {
        if (header != null) {
            String value = header.strip();
            try {
                if (value.matches("[0-9]+")) {
                    return now.plusSeconds(Integer.parseInt(value));
                }
                Instant date = ZonedDateTime.parse(value, DateTimeFormatter.RFC_1123_DATE_TIME).toInstant();
                if (date.isAfter(now)) {
                    return date;
                }
            } catch (NumberFormatException | DateTimeException ignored) {
                // Invalid Retry-After; use a short cooldown.
            }
        }
        return now.plusSeconds(30);
    }

    public static Unavailable badResponse() {
        return new Unavailable(HttpStatus.BAD_GATEWAY, null, null);
    }

    public static Unavailable busy() {
        return new Unavailable(HttpStatus.SERVICE_UNAVAILABLE, Instant.now().plusSeconds(1), null);
    }

    public static class Unavailable extends RuntimeException {
        private final HttpStatus status;
        private final Instant retryAt;

        Unavailable(HttpStatus status, Instant retryAt, Throwable cause) {
            this("Storefront request failed.", status, retryAt, cause);
        }

        protected Unavailable(String message, HttpStatus status, Instant retryAt, Throwable cause) {
            super(message, cause);
            this.status = status;
            this.retryAt = retryAt;
        }

        public HttpStatus status() {
            return status;
        }

        public Instant retryAt() {
            return retryAt;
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
