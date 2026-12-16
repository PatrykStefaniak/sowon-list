package com.patryk.sowon_list.pricing;

public record ListingKey(String storeId, String productId, String region) {
    public ListingKey {
        if (storeId.isBlank() || productId.isBlank() || !region.matches("[A-Z]{2}")) {
            throw new IllegalArgumentException("Expected a store, product and uppercase country code.");
        }
    }
}
