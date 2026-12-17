package com.patryk.sowon_list.pricing;

import java.time.OffsetDateTime;
import java.util.Objects;

/** Missing data is not an observation. Only a definitive store signal can mark a listing unavailable. */
public sealed interface ListingObservation permits PriceObservation, ListingObservation.Unavailable {
    ListingKey key();

    OffsetDateTime checkedAt();

    record Unavailable(ListingKey key, OffsetDateTime checkedAt) implements ListingObservation {
        public Unavailable {
            Objects.requireNonNull(key);
            Objects.requireNonNull(checkedAt);
        }
    }
}
