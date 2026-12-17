package com.patryk.sowon_list.wishlist;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.patryk.sowon_list.pricing.ListingKey;
import com.patryk.sowon_list.pricing.ListingObservation;
import com.patryk.sowon_list.pricing.PriceObservation;
import com.patryk.sowon_list.wishlist.WishlistRepository.SavedListing;

@Repository
class ListingRefreshRepository {
    // At most eight sequential requests (2 s connect + 5 s read each) per store lease.
    private static final int PAGE_SIZE = 8;
    private static final Duration LEASE = Duration.ofMinutes(2);
    private static final String WATCHED = """
            FROM listings l
            JOIN games g ON g.id = l.game_id
            JOIN stores s ON s.id = g.store_id
            WHERE s.enabled AND s.source = 'regional' AND s.slug = :store
              AND EXISTS (SELECT 1 FROM wishlist_items w WHERE w.listing_id = l.id)
            """;

    private final JdbcClient jdbc;
    private final WishlistRepository wishlist;

    ListingRefreshRepository(JdbcClient jdbc, WishlistRepository wishlist) {
        this.jdbc = jdbc;
        this.wishlist = wishlist;
    }

    record Claim(long id, ListingKey key, String currency, OffsetDateTime deadline) {}

    @Transactional
    List<Claim> claim(String store, Set<String> regions, OffsetDateTime now) {
        if (regions.isEmpty()) {
            return List.of();
        }
        // PostgreSQL timestamps have microsecond precision. Use the same token on every subsequent check.
        OffsetDateTime deadline = now.plus(LEASE).truncatedTo(ChronoUnit.MICROS);
        var claims = jdbc.sql("""
                SELECT l.id, g.store_product_id, l.region_code, l.currency
                """ + WATCHED + """
                  AND l.region_code IN (:regions) AND l.next_check_at <= :now
                ORDER BY l.next_check_at, l.id
                LIMIT :limit FOR UPDATE OF l SKIP LOCKED
                """).param("store", store).param("regions", regions).param("now", now).param("limit", PAGE_SIZE)
                .query((row, i) -> new Claim(row.getLong("id"),
                        new ListingKey(store, row.getString("store_product_id"), row.getString("region_code")),
                        row.getString("currency"), deadline)).list();
        if (!claims.isEmpty()) {
            jdbc.sql("UPDATE listings SET next_check_at = :deadline WHERE id IN (:ids)")
                    .param("deadline", deadline).param("ids", claims.stream().map(Claim::id).toList()).update();
        }
        return claims;
    }

    /** One request's worth of claims, all from the same page and market. */
    List<Claim> stillWatched(List<Claim> batch, OffsetDateTime now) {
        Claim first = batch.getFirst();
        // Leave enough time for a complete request; a later worker can reclaim the rest.
        if (!first.deadline().isAfter(now.plusSeconds(10))) {
            return List.of();
        }
        var active = jdbc.sql("SELECT l.id " + WATCHED + """
                  AND l.id IN (:ids) AND l.next_check_at = :deadline AND l.region_code = :region
                """).param("store", first.key().storeId()).param("region", first.key().region())
                .param("ids", batch.stream().map(Claim::id).toList()).param("deadline", first.deadline())
                .query(Long.class).list();
        return batch.stream().filter(c -> active.contains(c.id())).toList();
    }

    @Transactional
    void finish(Claim claim, ListingObservation observation, OffsetDateTime now, OffsetDateTime retryAfter) {
        if (!claim.deadline().isAfter(now)) {
            return;
        }
        ListingKey key = claim.key();
        var locked = jdbc.sql("""
                SELECT l.id, l.url, l.currency, l.current_price, l.last_checked_at
                """ + WATCHED + """
                  AND l.id = :id AND l.next_check_at = :deadline
                  AND g.store_product_id = :product AND l.region_code = :region
                FOR UPDATE OF l SKIP LOCKED
                """).param("id", claim.id()).param("deadline", claim.deadline()).param("store", key.storeId())
                .param("product", key.productId()).param("region", key.region())
                .query(WishlistRepository::mapListing).optional();
        if (locked.isEmpty()) {
            return;
        }

        SavedListing previous = locked.get();
        if (observation == null || !key.equals(observation.key())
                || (previous.checkedAt() != null && !observation.checkedAt().isAfter(previous.checkedAt()))
                || !previous.currency().equals(claim.currency())
                || (observation instanceof PriceObservation price && !previous.currency().equals(price.currency()))) {
            jdbc.sql("UPDATE listings SET next_check_at = ? WHERE id = ?")
                    .params(retryTime(previous, now, retryAfter), claim.id()).update();
            return;
        }
        switch (observation) {
            case PriceObservation price -> wishlist.updateLockedListing(previous, price, previous.url());
            case ListingObservation.Unavailable missing -> jdbc.sql("""
                    UPDATE listings SET is_available = false, last_checked_at = ?, next_check_at = ? WHERE id = ?
                    """).params(missing.checkedAt(), wishlist.nextCheckAfter(missing.checkedAt()), claim.id()).update();
        }
    }

    private OffsetDateTime retryTime(SavedListing previous, OffsetDateTime now, OffsetDateTime retryAfter) {
        // Time overdue grows with successive misses, even across restarts. No failure counter needed.
        long overdue = previous.checkedAt() == null ? 0
                : Duration.between(wishlist.nextCheckAfter(previous.checkedAt()), now).toSeconds();
        long seconds = Math.clamp(300 + overdue, 300, 3600);
        OffsetDateTime next = now.plusSeconds(seconds);
        if (retryAfter != null && retryAfter.isAfter(next)) {
            next = retryAfter;
        }
        return next.plusSeconds(ThreadLocalRandom.current().nextLong(61));
    }
}
