package com.patryk.sowon_list.pricing;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.Set;

public interface RegionalStoreAdapter {
    String storeId();

    /** Validate locally so a bad item never triggers lookups earlier in the batch. */
    void requireProductId(String productId);

    List<SearchPreview> search(String title, String region);

    Optional<ConfirmedOffer> confirm(String productId, String region);

    /** Maximum IDs in one outbound request, so demand can be rechecked between requests. */
    default int refreshBatchSize() {
        return 1;
    }

    /** Omitted IDs have no confirmed observation, not a zero price or proven unavailability. */
    List<? extends ListingObservation> refresh(Set<String> productIds, String region);

    record SearchPreview(ListingKey key, String title, String url, String coverUrl, String currency,
            BigDecimal currentPrice, BigDecimal regularPrice, BigDecimal discountPercent) {
        public SearchPreview {
            RegionalStores.validateCurrency(key, currency);
            if (!PriceObservation.isValidPrice(currentPrice) || !PriceObservation.isValidPrice(regularPrice)) {
                throw new IllegalArgumentException("Invalid preview prices.");
            }
        }
    }
}
