package com.patryk.sowon_list.gog;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Set;

import org.junit.jupiter.api.Test;

import com.patryk.sowon_list.pricing.ListingKey;
import com.patryk.sowon_list.pricing.PricingMetrics;

/** Opt in with -Dtest=GogLiveIT; the ordinary offline unit suite does not run *IT. */
class GogLiveIT {
    @Test
    void findsConfirmsAndRefreshesTheSamePolishEdition() {
        var client = new GogClient(30, new PricingMetrics());
        var key = new ListingKey("gog", "2093619782", "PL");
        var preview = client.search("Cyberpunk 2077", key.region()).stream()
                .filter(item -> item.key().equals(key)).findFirst().orElseThrow();
        var offer = client.confirm(key.productId(), key.region()).orElseThrow();
        var refreshed = client.refresh(Set.of(key.productId()), key.region()).getFirst();

        assertThat(preview.currency()).isEqualTo("PLN");
        assertThat(offer.observation().key()).isEqualTo(key);
        assertThat(offer.observation().currency()).isEqualTo(preview.currency());
        assertThat(offer.url()).contains("/game/cyberpunk_2077");
        assertThat(refreshed.key()).isEqualTo(key);
        assertThat(refreshed.currency()).isEqualTo(preview.currency());
        assertThat(refreshed.currentPrice()).isEqualByComparingTo(offer.observation().currentPrice());
        assertThat(refreshed.currentPrice()).isEqualByComparingTo(preview.currentPrice());
    }
}
