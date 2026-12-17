package com.patryk.sowon_list.pricing;

import java.util.Map;
import java.util.function.Supplier;

import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClientResponseException;

/** Per-instance intervals. Fixed sources only: no user, URI, title or product labels. */
@Component
public final class PricingMetrics {
    public final Counters steam = new Counters();
    public final Counters gog = new Counters();
    public final Counters cheapShark = new Counters();

    public Map<String, Snapshot> drain() {
        return Map.of("steam", steam.drain(), "gog", gog.drain(), "cheapshark", cheapShark.drain());
    }

    public record Snapshot(long requests, long meanMs, long maxMs, long failures, long throttled,
            long blocked, long missingQuotes, long currencyMismatches) {}

    public static final class Counters {
        private long requests;
        private long totalNanos;
        private long maxNanos;
        private long failures;
        private long throttled;
        private long blocked;
        private long missingQuotes;
        private long currencyMismatches;

        /** Measure the HTTP exchange including decoding; never hold the counter lock across I/O. */
        public <T> T request(Supplier<T> exchange) {
            long start = System.nanoTime();
            try {
                T result = exchange.get();
                record(System.nanoTime() - start, false, false);
                return result;
            } catch (RuntimeException failure) {
                boolean limited = failure instanceof RestClientResponseException response
                        && response.getStatusCode().value() == 429;
                record(System.nanoTime() - start, true, limited);
                throw failure;
            }
        }

        private synchronized void record(long nanos, boolean failed, boolean limited) {
            requests++;
            totalNanos += nanos;
            maxNanos = Math.max(maxNanos, nanos);
            if (failed) {
                failures++;
            }
            if (limited) {
                throttled++;
            }
        }

        public synchronized void blocked() {
            blocked++;
        }

        public synchronized void missingQuotes(int count) {
            missingQuotes += count;
        }

        public synchronized void currencyMismatch() {
            currencyMismatches++;
        }

        private synchronized Snapshot drain() {
            var snapshot = new Snapshot(requests, requests == 0 ? 0 : totalNanos / requests / 1_000_000,
                    maxNanos / 1_000_000, failures, throttled, blocked, missingQuotes, currencyMismatches);
            requests = totalNanos = maxNanos = failures = throttled = blocked = missingQuotes = currencyMismatches = 0;
            return snapshot;
        }
    }
}
