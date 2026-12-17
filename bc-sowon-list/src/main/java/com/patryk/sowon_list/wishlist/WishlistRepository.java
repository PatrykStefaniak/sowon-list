package com.patryk.sowon_list.wishlist;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import com.patryk.sowon_list.auth.PasswordAccounts.AccountPrincipal;
import com.patryk.sowon_list.pricing.ConfirmedOffer;
import com.patryk.sowon_list.pricing.ListingKey;
import com.patryk.sowon_list.pricing.PriceObservation;

@Repository
class WishlistRepository {
    private static final String ITEM_COLUMNS = """
            s.slug, g.store_product_id, l.region_code, s.name AS store_name,
            g.title, g.cover_url, l.url, l.currency, l.current_price, w.target_price,
            l.is_available, l.last_checked_at, w.added_at
            """.stripTrailing();

    private final JdbcClient jdbc;
    private final Duration refreshInterval;

    WishlistRepository(JdbcClient jdbc, @Value("${sowon.pricing.refresh-interval:PT12H}") Duration refreshInterval) {
        if (!refreshInterval.isPositive()) {
            throw new IllegalArgumentException("Expected a positive price refresh interval.");
        }
        this.jdbc = jdbc;
        this.refreshInterval = refreshInterval;
    }

    List<WishlistItem> findItems(long userId) {
        return jdbc.sql("""
                SELECT %s
                FROM wishlist_items w
                JOIN listings l ON l.id = w.listing_id
                JOIN games g ON g.id = l.game_id
                JOIN stores s ON s.id = g.store_id
                WHERE w.user_id = ?
                ORDER BY w.added_at DESC, w.listing_id
                """.formatted(ITEM_COLUMNS)).param(userId).query(WishlistRepository::mapItem).list();
    }

    Optional<WishlistItem> updateTarget(long userId, ListingKey key, BigDecimal targetPrice) {
        return jdbc.sql("""
                UPDATE wishlist_items w
                SET target_price = :target
                FROM listings l
                JOIN games g ON g.id = l.game_id
                JOIN stores s ON s.id = g.store_id
                WHERE w.user_id = :user AND w.listing_id = l.id
                    AND s.slug = :store AND g.store_product_id = :product AND l.region_code = :region
                RETURNING %s
                """.formatted(ITEM_COLUMNS)).param("target", targetPrice, Types.NUMERIC).param("user", userId)
                .param("store", key.storeId()).param("product", key.productId()).param("region", key.region())
                .query(WishlistRepository::mapItem).optional();
    }

    void deleteItem(long userId, ListingKey key) {
        jdbc.sql("""
                DELETE FROM wishlist_items w
                USING listings l
                JOIN games g ON g.id = l.game_id
                JOIN stores s ON s.id = g.store_id
                WHERE w.user_id = :user AND w.listing_id = l.id
                    AND s.slug = :store AND g.store_product_id = :product AND l.region_code = :region
                """).param("user", userId).param("store", key.storeId())
                .param("product", key.productId()).param("region", key.region()).update();
    }

    private static WishlistItem mapItem(ResultSet row, int rowNumber) throws SQLException {
        return new WishlistItem(row.getString("slug"), row.getString("store_product_id"),
                row.getString("region_code"), row.getString("store_name"), row.getString("title"),
                row.getString("cover_url"), row.getString("url"), row.getString("currency"),
                row.getBigDecimal("current_price"), row.getBigDecimal("target_price"),
                row.getBoolean("is_available"), row.getObject("last_checked_at", OffsetDateTime.class),
                row.getObject("added_at", OffsetDateTime.class));
    }

    boolean lockAccount(AccountPrincipal account) {
        return jdbc.sql("SELECT id FROM users WHERE id = ? AND credential_version = ? FOR SHARE")
                .params(account.id(), account.credentialVersion()).query(Long.class).optional().isPresent();
    }

    Optional<Long> lockStore(String slug, String source) {
        return jdbc.sql("SELECT id FROM stores WHERE slug = ? AND source = ? AND enabled FOR SHARE")
                .params(slug, source).query(Long.class).optional();
    }

    long saveGame(long storeId, ConfirmedOffer offer) {
        String thumb = offer.coverUrl();
        return jdbc.sql("""
                INSERT INTO games (store_id, store_product_id, title, cover_url, release_date)
                VALUES (:store, :product, :title, :cover, :release)
                ON CONFLICT (store_id, store_product_id) DO UPDATE SET
                    title = EXCLUDED.title,
                    cover_url = COALESCE(EXCLUDED.cover_url, games.cover_url),
                    release_date = COALESCE(EXCLUDED.release_date, games.release_date),
                    updated_at = now()
                RETURNING id
                """).param("store", storeId).param("product", offer.observation().key().productId())
                .param("title", offer.title()).param("cover", thumb == null || thumb.isBlank() ? null : thumb)
                .param("release", offer.releaseDate(), Types.DATE).query(Long.class).single();
    }

    OffsetDateTime nextCheckAfter(OffsetDateTime checkedAt) {
        return checkedAt.plus(refreshInterval);
    }

    SavedListing saveListing(long gameId, PriceObservation item, String url) {
        BigDecimal price = item.currentPrice();
        String currency = item.currency();
        OffsetDateTime nextCheck = nextCheckAfter(item.checkedAt());
        Optional<Long> inserted = jdbc.sql("""
                INSERT INTO listings (game_id, region_code, url, currency, current_price, last_checked_at, next_check_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (game_id, region_code) DO NOTHING
                RETURNING id
                """).params(gameId, item.key().region(), url, currency, price, item.checkedAt(), nextCheck)
                .query(Long.class).optional();
        if (inserted.isPresent()) {
            var listing = new SavedListing(inserted.get(), url, currency, price, item.checkedAt());
            recordPrice(listing);
            return listing;
        }

        SavedListing previous = jdbc.sql("""
                SELECT id, url, currency, current_price, last_checked_at
                FROM listings WHERE game_id = ? AND region_code = ? FOR UPDATE
                """).params(gameId, item.key().region())
                .query(WishlistRepository::mapListing).single();
        return updateLockedListing(previous, item, url);
    }

    static SavedListing mapListing(ResultSet row, int rowNumber) throws SQLException {
        return new SavedListing(row.getLong("id"), row.getString("url"), row.getString("currency"),
                row.getBigDecimal("current_price"), row.getObject("last_checked_at", OffsetDateTime.class));
    }

    // Both wishlist adds and background checks hold the listing lock through the history write.
    SavedListing updateLockedListing(SavedListing previous, PriceObservation item, String url) {
        BigDecimal price = item.currentPrice();
        String currency = item.currency();
        // All users' targets are denominated in the listing's original currency.
        if (!previous.currency().equals(currency)) {
            throw new CurrencyMismatch();
        }
        if (previous.checkedAt() != null && item.checkedAt().isBefore(previous.checkedAt())) {
            return previous;
        }
        var current = new SavedListing(previous.id(), url, currency, price, item.checkedAt());
        jdbc.sql("""
                UPDATE listings SET url = ?, current_price = ?, last_checked_at = ?, next_check_at = ?, is_available = true
                WHERE id = ?
                """).params(current.url(), price, current.checkedAt(), nextCheckAfter(item.checkedAt()), previous.id())
                .update();
        if (!Objects.equals(previous.price(), price)) {
            recordPrice(current);
        }
        return current;
    }

    private void recordPrice(SavedListing listing) {
        jdbc.sql("INSERT INTO price_history (listing_id, price, currency, recorded_at) VALUES (?, ?, ?, ?)")
                .params(listing.id(), listing.price(), listing.currency(), listing.checkedAt()).update();
    }

    WishlistEntry addItem(long userId, long listingId, BigDecimal targetPrice) {
        // The listing lock serializes adds; the membership lock makes the read safe against deletes and edits.
        Optional<WishlistEntry> existing = jdbc.sql("""
                SELECT target_price, added_at
                FROM wishlist_items WHERE user_id = ? AND listing_id = ? FOR UPDATE
                """).params(userId, listingId)
                .query((row, number) -> new WishlistEntry(false, row.getBigDecimal("target_price"),
                        row.getObject("added_at", OffsetDateTime.class))).optional();
        if (existing.isPresent()) {
            return existing.get();
        }

        return jdbc.sql("""
                INSERT INTO wishlist_items (user_id, listing_id, target_price)
                VALUES (:user, :listing, :target)
                RETURNING target_price, added_at
                """).param("user", userId).param("listing", listingId).param("target", targetPrice, Types.NUMERIC)
                .query((row, number) -> new WishlistEntry(true, row.getBigDecimal("target_price"),
                        row.getObject("added_at", OffsetDateTime.class))).single();
    }

    record WishlistItem(String storeId, String productId, String region, String storeName, String title,
            String coverUrl, String url, String currency, BigDecimal currentPrice, BigDecimal targetPrice,
            boolean isAvailable, OffsetDateTime lastCheckedAt, OffsetDateTime addedAt) {}

    record SavedListing(long id, String url, String currency, BigDecimal price, OffsetDateTime checkedAt) {}

    static final class CurrencyMismatch extends RuntimeException {}

    record WishlistEntry(boolean added, BigDecimal targetPrice, OffsetDateTime addedAt) {}
}
