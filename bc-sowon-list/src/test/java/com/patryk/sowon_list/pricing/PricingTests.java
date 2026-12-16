package com.patryk.sowon_list.pricing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

import com.patryk.sowon_list.cheapshark.CheapSharkClient.DealOffer;

class PricingTests {
    private static final OffsetDateTime CHECKED = OffsetDateTime.parse("2026-12-16T13:00:00.123456789+01:00");

    @Test
    void acceptsExactDatabaseAmountsWithoutRoundingOrInferringCurrencyScale() {
        var key = new ListingKey("steam", "620", "JP");
        for (String amount : List.of("0", "1400.000", "99999999.99")) {
            var quote = new PriceObservation(key, "JPY", new BigDecimal(amount), CHECKED);
            assertThat(quote.currentPrice()).isEqualTo(new BigDecimal(amount).setScale(2));
        }
        for (String amount : List.of("-0.01", "0.001", "100000000")) {
            assertThatIllegalArgumentException().isThrownBy(() ->
                    new PriceObservation(key, "JPY", new BigDecimal(amount), CHECKED));
        }
        assertThatIllegalArgumentException().isThrownBy(() -> new PriceObservation(key, "JPY", null, CHECKED));
        assertThatIllegalArgumentException().isThrownBy(() -> new PriceObservation(key, "jp", BigDecimal.ONE, CHECKED));
    }

    @Test
    void rejectsFallbackCurrenciesForPreviewsAndConfirmedPrices() {
        for (String store : List.of("steam", "gog")) {
            var polish = new ListingKey(store, "42", "PL");
            assertThatIllegalArgumentException().isThrownBy(() ->
                    new PriceObservation(polish, "USD", BigDecimal.TEN, CHECKED));
            assertThatIllegalArgumentException().isThrownBy(() ->
                    new RegionalStoreAdapter.SearchPreview(polish, "Game", "https://example.test", null,
                            "EUR", BigDecimal.TEN, BigDecimal.TEN, BigDecimal.ZERO));
        }
    }

    @Test
    void cheapSharkMapsSellerProductAndRedirectSeparatelyAndNormalizesTimes() {
        var deal = new DealOffer("2", "42", "Game", BigDecimal.TEN, "cover", 86400L);
        var offer = deal.confirmed("abc+/=", CHECKED);
        assertThat(offer.observation().key()).isEqualTo(new ListingKey("cheapshark:2", "42", "US"));
        assertThat(offer.observation().currency()).isEqualTo("USD");
        assertThat(offer.observation().checkedAt().toString()).isEqualTo("2026-12-16T12:00:00.123456Z");
        assertThat(offer.url()).isEqualTo("https://www.cheapshark.com/redirect?dealID=abc%2B%2F%3D");
        assertThat(offer.releaseDate()).isEqualTo("1970-01-02");
        assertThat(offer.coverUrl()).isEqualTo("cover");
    }

    @Test
    void onlyRegisteredAdaptersHandleExplicitMarkets() {
        var steam = mock(RegionalStoreAdapter.class);
        when(steam.storeId()).thenReturn("steam");
        var stores = new RegionalStores(List.of(steam));
        var verified = Map.of("PL", "PLN", "ES", "EUR", "JP", "JPY", "US", "USD");
        assertThat(RegionalStores.markets("steam")).containsAllEntriesOf(verified);
        assertThat(RegionalStores.markets("gog")).containsAllEntriesOf(verified);
        assertThat(RegionalStores.markets("cheapshark:2")).isEmpty();
        assertThat(stores.adapter("steam", "PL")).contains(steam);
        assertThat(stores.adapter("steam", "ZZ")).isEmpty();
        assertThat(stores.adapter("gog", "PL")).isEmpty();
        assertThatIllegalStateException().isThrownBy(() -> new RegionalStores(List.of(steam, steam)));
    }
}
