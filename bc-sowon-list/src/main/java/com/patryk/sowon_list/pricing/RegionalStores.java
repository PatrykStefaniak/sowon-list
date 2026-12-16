package com.patryk.sowon_list.pricing;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Component;

@Component
public class RegionalStores {
    // Pilot markets verified by SowonList, not the stores' full coverage. Expand at catalog rollout
    // after checking search, confirmation and refresh. Each listing tracks one currency per country.
    private static final Map<String, Map<String, String>> MARKETS = Map.of(
            "steam", Map.of("PL", "PLN", "ES", "EUR", "JP", "JPY", "US", "USD"),
            "gog", Map.of("PL", "PLN", "ES", "EUR", "JP", "JPY", "US", "USD"));

    private final Map<String, RegionalStoreAdapter> adapters;

    RegionalStores(List<RegionalStoreAdapter> adapters) {
        this.adapters = adapters.stream().collect(Collectors.toUnmodifiableMap(
                RegionalStoreAdapter::storeId, Function.identity()));
    }

    public static Map<String, String> markets(String storeId) {
        return MARKETS.getOrDefault(storeId, Map.of());
    }

    static void validateCurrency(ListingKey key, String currency) {
        Map<String, String> markets = MARKETS.get(key.storeId());
        if (currency == null || !currency.matches("[A-Z]{3}")
                || (markets != null && !currency.equals(markets.get(key.region())))) {
            throw new IllegalArgumentException("Invalid currency for the requested market.");
        }
    }

    public Optional<RegionalStoreAdapter> adapter(String storeId, String region) {
        return markets(storeId).containsKey(region) ? Optional.ofNullable(adapters.get(storeId)) : Optional.empty();
    }
}
