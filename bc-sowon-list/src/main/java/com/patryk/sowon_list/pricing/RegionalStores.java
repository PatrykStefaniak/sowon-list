package com.patryk.sowon_list.pricing;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Component;

@Component
public class RegionalStores {
    // Verified storefront pairs, not currency-to-country inference. One currency per listing.
    private static final Map<String, String> COMMON = Map.ofEntries(
            Map.entry("AU", "AUD"), Map.entry("BR", "BRL"), Map.entry("CA", "CAD"), Map.entry("CH", "CHF"),
            Map.entry("DE", "EUR"), Map.entry("ES", "EUR"), Map.entry("FR", "EUR"), Map.entry("GB", "GBP"),
            Map.entry("IT", "EUR"), Map.entry("JP", "JPY"), Map.entry("MX", "MXN"), Map.entry("NL", "EUR"),
            Map.entry("NZ", "NZD"), Map.entry("PL", "PLN"), Map.entry("PT", "EUR"), Map.entry("US", "USD"));
    private static final Map<String, Map<String, String>> MARKETS = Map.of("steam", COMMON, "gog", COMMON);

    private final Map<String, RegionalStoreAdapter> adapters;

    RegionalStores(List<RegionalStoreAdapter> adapters) {
        this.adapters = adapters.stream().collect(Collectors.toUnmodifiableMap(
                RegionalStoreAdapter::storeId, Function.identity()));
    }

    public static Map<String, String> markets(String storeId) {
        return MARKETS.getOrDefault(storeId, Map.of());
    }

    public Map<String, String> activeMarkets(String storeId) {
        return adapters.containsKey(storeId) ? markets(storeId) : Map.of();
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
