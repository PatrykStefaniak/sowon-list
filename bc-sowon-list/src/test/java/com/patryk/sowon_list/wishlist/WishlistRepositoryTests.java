package com.patryk.sowon_list.wishlist;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

import com.patryk.sowon_list.pricing.ConfirmedOffer;
import com.patryk.sowon_list.pricing.ListingKey;
import com.patryk.sowon_list.pricing.PriceObservation;
import com.patryk.sowon_list.wishlist.WishlistRepository.SavedListing;

@SpringBootTest
@Transactional
class WishlistRepositoryTests {
    private static final OffsetDateTime FIRST = OffsetDateTime.parse("2026-12-16T12:00:00Z");
    private final String product = UUID.randomUUID().toString();

    @Autowired
    private WishlistRepository wishlist;
    @Autowired
    private JdbcClient jdbc;

    @Test
    void sharesProductAcrossCountriesButNotAcrossStores() {
        assertThat(wishlist.lockStore("steam", "cheapshark")).isEmpty();
        var polish = save("steam", "PL", "PLN", "40.49");
        var spanish = save("steam", "ES", "EUR", "9.69");
        var otherStore = save("gog", "PL", "PLN", "59.69");

        assertThat(gameId(polish)).isEqualTo(gameId(spanish)).isNotEqualTo(gameId(otherStore));
        assertThat(polish.id()).isNotEqualTo(spanish.id());
        assertThat(jdbc.sql("""
                SELECT l.region_code || ':' || l.currency || ':' || p.currency || ':' || p.price
                FROM games g JOIN listings l ON g.id = l.game_id
                JOIN price_history p ON p.listing_id = l.id WHERE g.store_product_id = ?
                """).param(product).query(String.class).list())
                .containsExactlyInAnyOrder("PL:PLN:PLN:40.49", "ES:EUR:EUR:9.69", "PL:PLN:PLN:59.69");
    }

    @Test
    void unchangedQuotesAdvanceFreshnessButLateQuotesCannotOverwriteTheListingOrHistory() {
        var first = save("gog", "PL", "PLN", "19.90");
        long gameId = gameId(first);
        var key = new ListingKey("gog", product, "PL");
        var same = new PriceObservation(key, "PLN", new BigDecimal("19.9"), FIRST.plusHours(1));
        var latest = wishlist.saveListing(gameId, same, first.url());
        assertThat(latest.checkedAt()).isEqualTo(same.checkedAt());
        var late = new PriceObservation(key, "PLN", BigDecimal.TEN, FIRST.plusMinutes(30));
        assertThat(wishlist.saveListing(gameId, late, "https://example.test/old")).isEqualTo(latest);
        var changed = new PriceObservation(key, "PLN", BigDecimal.ZERO, FIRST.plusHours(2));
        wishlist.saveListing(gameId, changed, first.url());
        wishlist.saveListing(gameId, changed, first.url());
        assertThat(jdbc.sql("SELECT price FROM price_history WHERE listing_id = ? ORDER BY recorded_at")
                .param(first.id()).query(BigDecimal.class).list())
                .containsExactly(new BigDecimal("19.90"), new BigDecimal("0.00"));
    }

    private SavedListing save(String store, String region, String currency, String amount) {
        var key = new ListingKey(store, product, region);
        var quote = new PriceObservation(key, currency, new BigDecimal(amount), FIRST);
        var offer = new ConfirmedOffer(quote, "https://example.test/" + store, "Test game", null, null);
        long storeId = wishlist.lockStore(store, "regional").orElseThrow();
        return wishlist.saveListing(wishlist.saveGame(storeId, offer), quote, offer.url());
    }

    private long gameId(SavedListing listing) {
        return jdbc.sql("SELECT game_id FROM listings WHERE id = ?").param(listing.id()).query(Long.class).single();
    }
}
