package com.patryk.sowon_list.pricing;

import java.time.LocalDate;
import java.util.Objects;

/** Metadata and listing link resolved by the seller or provider, not the browser. */
public record ConfirmedOffer(PriceObservation observation, String url, String title, String coverUrl,
        LocalDate releaseDate) {
    public ConfirmedOffer {
        Objects.requireNonNull(observation);
        if (url.isBlank() || title.isBlank()) {
            throw new IllegalArgumentException("A verified offer needs a listing link and title.");
        }
    }
}
