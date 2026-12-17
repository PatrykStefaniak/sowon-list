package com.patryk.sowon_list.wishlist;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.patryk.sowon_list.pricing.PricingMetrics;

/** Read-only reporting runs even with polling paused. No public monitoring endpoint. */
@Component
class PricingReport {
    private static final Logger log = LoggerFactory.getLogger(PricingReport.class);
    private final PricingMetrics metrics;
    private final ListingRefreshRepository listings;
    private final Duration refreshInterval;

    PricingReport(PricingMetrics metrics, ListingRefreshRepository listings,
            @Value("${sowon.pricing.refresh-interval:PT12H}") Duration refreshInterval) {
        this.metrics = metrics;
        this.listings = listings;
        this.refreshInterval = refreshInterval;
    }

    @Scheduled(fixedDelayString = "${sowon.pricing.report-interval:PT15M}",
            initialDelayString = "${sowon.pricing.report-interval:PT15M}")
    void report() {
        metrics.drain().forEach((source, stats) -> log.info("Pricing source={} {}", source, stats));
        var now = OffsetDateTime.now(ZoneOffset.UTC);
        log.info("Pricing watched listings: {}", listings.backlog(now, now.minus(refreshInterval)));
    }
}
