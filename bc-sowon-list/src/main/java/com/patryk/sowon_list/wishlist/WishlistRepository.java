package com.patryk.sowon_list.wishlist;

import java.math.BigDecimal;
import java.sql.Types;
import java.time.OffsetDateTime;
import java.util.Objects;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import com.patryk.sowon_list.auth.PasswordAccounts.AccountPrincipal;
import com.patryk.sowon_list.cheapshark.CheapSharkClient;
import com.patryk.sowon_list.wishlist.WishlistService.ResolvedItem;

@Repository
class WishlistRepository {
    private final JdbcClient jdbc;

    WishlistRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    boolean lockAccount(AccountPrincipal account) {
        return jdbc.sql("SELECT id FROM users WHERE id = ? AND credential_version = ? FOR SHARE")
                .params(account.id(), account.credentialVersion()).query(Long.class).optional().isPresent();
    }

    Optional<Long> lockStore(String slug) {
        return jdbc.sql("SELECT id FROM stores WHERE slug = ? AND source = 'cheapshark' AND enabled FOR SHARE")
                .param(slug).query(Long.class).optional();
    }

    long saveGame(long storeId, ResolvedItem item) {
        String thumb = item.offer().thumb();
        return jdbc.sql("""
                INSERT INTO games (store_id, store_product_id, title, cover_url, release_date)
                VALUES (:store, :product, :title, :cover, :release)
                ON CONFLICT (store_id, store_product_id) DO UPDATE SET
                    title = EXCLUDED.title,
                    cover_url = COALESCE(EXCLUDED.cover_url, games.cover_url),
                    release_date = COALESCE(EXCLUDED.release_date, games.release_date),
                    updated_at = now()
                RETURNING id
                """).param("store", storeId).param("product", item.key().productId())
                .param("title", item.offer().name()).param("cover", thumb == null || thumb.isBlank() ? null : thumb)
                .param("release", item.releaseDate(), Types.DATE).query(Long.class).single();
    }

    SavedListing saveListing(long gameId, ResolvedItem item) {
        BigDecimal price = item.offer().salePrice().setScale(2);
        String currency = CheapSharkClient.CURRENCY;
        Optional<Long> inserted = jdbc.sql("""
                INSERT INTO listings (game_id, region_code, url, currency, current_price, last_checked_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT (game_id, region_code) DO NOTHING
                RETURNING id
                """).params(gameId, item.key().region(), item.url(), currency, price, item.checkedAt())
                .query(Long.class).optional();
        if (inserted.isPresent()) {
            var listing = new SavedListing(inserted.get(), item.url(), currency, price, item.checkedAt());
            recordPrice(listing);
            return listing;
        }

        SavedListing previous = jdbc.sql("""
                SELECT id, url, currency, current_price, last_checked_at
                FROM listings WHERE game_id = ? AND region_code = ? FOR UPDATE
                """).params(gameId, item.key().region())
                .query((row, number) -> new SavedListing(row.getLong("id"), row.getString("url"),
                        row.getString("currency"), row.getBigDecimal("current_price"),
                        row.getObject("last_checked_at", OffsetDateTime.class))).single();
        if (previous.checkedAt() != null && item.checkedAt().isBefore(previous.checkedAt())) {
            return previous;
        }
        var current = new SavedListing(previous.id(), item.url(), currency, price, item.checkedAt());
        jdbc.sql("""
                UPDATE listings SET url = ?, currency = ?, current_price = ?, last_checked_at = ?, is_available = true
                WHERE id = ?
                """).params(current.url(), current.currency(), price, current.checkedAt(), previous.id()).update();
        if (!Objects.equals(previous.price(), price) || !previous.currency().equals(current.currency())) {
            recordPrice(current);
        }
        return current;
    }

    private void recordPrice(SavedListing listing) {
        jdbc.sql("INSERT INTO price_history (listing_id, price, currency, recorded_at) VALUES (?, ?, ?, ?)")
                .params(listing.id(), listing.price(), listing.currency(), listing.checkedAt()).update();
    }

    WishlistEntry addItem(long userId, long listingId, BigDecimal targetPrice) {
        return jdbc.sql("""
                INSERT INTO wishlist_items (user_id, listing_id, target_price)
                VALUES (:user, :listing, :target)
                ON CONFLICT (user_id, listing_id) DO NOTHING
                RETURNING target_price, added_at
                """).param("user", userId).param("listing", listingId).param("target", targetPrice, Types.NUMERIC)
                .query((row, number) -> new WishlistEntry(true, row.getBigDecimal("target_price"),
                        row.getObject("added_at", OffsetDateTime.class))).optional().orElseGet(() -> jdbc.sql("""
                        SELECT target_price, added_at FROM wishlist_items WHERE user_id = ? AND listing_id = ?
                        """).params(userId, listingId)
                        .query((row, number) -> new WishlistEntry(false, row.getBigDecimal("target_price"),
                                row.getObject("added_at", OffsetDateTime.class))).single());
    }

    record SavedListing(long id, String url, String currency, BigDecimal price, OffsetDateTime checkedAt) {}

    record WishlistEntry(boolean added, BigDecimal targetPrice, OffsetDateTime addedAt) {}
}
