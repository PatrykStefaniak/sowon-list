package com.patryk.sowon_list.pricing;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Set;
import java.util.stream.Stream;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import com.patryk.sowon_list.gog.GogClient;
import com.patryk.sowon_list.steam.SteamClient;

/** Opt-in: use a small group of countries at a time to stay within the storefront budgets. */
@SpringBootTest(classes = {RegionalStores.class, PricingMetrics.class, SteamClient.class, GogClient.class},
        webEnvironment = SpringBootTest.WebEnvironment.NONE,
        properties = {"sowon.steam.enabled=true", "sowon.gog.enabled=true"})
class RegionalMarketsLiveIT {
    @Autowired
    private RegionalStores stores;

    static Stream<String> regions() {
        return Stream.of(System.getProperty("markets", "GB").split(","));
    }

    @ParameterizedTest
    @MethodSource("regions")
    void checksStorefronts(String region) {
        verify("steam", region, "Portal 2", "620");
        verify("gog", region, "Cyberpunk 2077", "2093619782");
    }

    private void verify(String store, String region, String title, String productId) {
        var adapter = stores.adapter(store, region).orElseThrow();
        var key = new ListingKey(store, productId, region);
        var candidate = adapter.search(title, region).stream()
                .filter(p -> p.key().equals(key)).findFirst().orElseThrow();
        var confirmed = adapter.confirm(productId, region).orElseThrow().observation();
        var result = adapter.refresh(Set.of(productId), region).getFirst();
        assertThat(result).isInstanceOf(PriceObservation.class);
        var refreshed = (PriceObservation) result;
        assertThat(candidate.currency()).isEqualTo(stores.activeMarkets(store).get(region));
        for (var quote : List.of(confirmed, refreshed)) {
            assertThat(quote.key()).isEqualTo(key);
            assertThat(quote.currency()).isEqualTo(candidate.currency());
            assertThat(quote.currentPrice()).isEqualByComparingTo(candidate.currentPrice());
        }
    }
}
