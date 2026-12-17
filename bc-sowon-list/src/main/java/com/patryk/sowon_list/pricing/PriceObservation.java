package com.patryk.sowon_list.pricing;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.Objects;

/** A confirmed price, never a placeholder for a missing quote. */
public record PriceObservation(ListingKey key, String currency, BigDecimal currentPrice, OffsetDateTime checkedAt)
        implements ListingObservation {
    private static final BigDecimal MAX_PRICE = new BigDecimal("99999999.99");

    public PriceObservation {
        Objects.requireNonNull(key);
        RegionalStores.validateCurrency(key, currency);
        if (!isValidPrice(currentPrice)) {
            throw new IllegalArgumentException("Expected a nonnegative NUMERIC(10,2) price.");
        }
        currentPrice = currentPrice.setScale(2);
        // Match PostgreSQL timestamp precision before comparing concurrent observations.
        checkedAt = checkedAt.withOffsetSameInstant(ZoneOffset.UTC).truncatedTo(ChronoUnit.MICROS);
    }

    public static boolean isValidPrice(BigDecimal price) {
        return price != null && price.signum() >= 0 && price.compareTo(MAX_PRICE) <= 0
                && price.stripTrailingZeros().scale() <= 2;
    }
}
