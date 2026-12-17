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

import com.patryk.sowon_list.cheapshark.CheapSharkClient;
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
            WHERE s.enabled
              AND EXISTS (SELECT 1 FROM wishlist_items w WHERE w.listing_id = l.id)
            """;
    private static final String CHEAPSHARK_DUE = WATCHED + """
              AND s.source = 'cheapshark' AND l.region_code = 'US' AND l.currency = 'USD'
              AND g.store_product_id ~ '^[0-9]+$' AND l.next_check_at <= :now
            """;

    private final JdbcClient jdbc;
    private final WishlistRepository wishlist;

    ListingRefreshRepository(JdbcClient jdbc, WishlistRepository wishlist) {
        this.jdbc = jdbc;
        this.wishlist = wishlist;
    }

    record Claim(long id, ListingKey key, String currency, OffsetDateTime deadline) {}

    record Backlog(String store, long watched, long due, long stale, long oldestDueSeconds) {}

    /** A retry or lease advances next_check_at, but must not hide an aging confirmed price. */
    List<Backlog> backlog(OffsetDateTime now, OffsetDateTime staleBefore) {
        return jdbc.sql("""
                SELECT s.slug, count(*) AS watched,
                       count(*) FILTER (WHERE l.next_check_at <= :now) AS due,
                       count(*) FILTER (WHERE l.last_checked_at IS NULL OR l.last_checked_at <= :stale) AS stale,
                       greatest(0, floor(extract(epoch FROM (CAST(:now AS timestamptz) - min(l.next_check_at))))) AS age
                """ + WATCHED + """
                  AND (s.slug IN ('steam', 'gog') OR s.source = 'cheapshark')
                GROUP BY s.slug ORDER BY s.slug
                """).param("now", now).param("stale", staleBefore)
                .query((row, i) -> new Backlog(row.getString("slug"), row.getLong("watched"), row.getLong("due"),
                        row.getLong("stale"), row.getLong("age"))).list();
    }

    @Transactional
    List<Claim> claim(String store, Set<String> regions, OffsetDateTime now) {
        if (regions.isEmpty()) {
            return List.of();
        }
        return lease(jdbc.sql("""
                SELECT l.id, s.slug, g.store_product_id, l.region_code, l.currency
                """ + WATCHED + """
                  AND s.source = 'regional' AND s.slug = :store
                  AND l.region_code IN (:regions) AND l.next_check_at <= :now
                ORDER BY l.next_check_at, l.id
                LIMIT :limit FOR UPDATE OF l SKIP LOCKED
                """).param("store", store).param("regions", regions).param("now", now).param("limit", PAGE_SIZE), now);
    }

    boolean hasDueCheapShark(OffsetDateTime now) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 " + CHEAPSHARK_DUE + ")")
                .param("now", now).query(Boolean.class).single();
    }

    @Transactional
    List<Claim> claimCheapShark(Set<String> sellers, OffsetDateTime now) {
        if (sellers.isEmpty()) {
            return List.of();
        }
        // Lock one representative listing per game first. Otherwise competing SKIP LOCKED scans
        // could split sellers of the same game between requests.
        return lease(jdbc.sql("""
                WITH candidates AS (
                    SELECT g.store_product_id, min(l.id) AS anchor_id
                """ + CHEAPSHARK_DUE + """
                      AND s.slug IN (:sellers)
                    GROUP BY g.store_product_id
                    ORDER BY min(l.next_check_at), min(l.id)
                    LIMIT :limit
                ), batch AS MATERIALIZED (
                    SELECT c.store_product_id
                    FROM candidates c JOIN listings anchor ON anchor.id = c.anchor_id
                    WHERE anchor.next_check_at <= :now
                    FOR UPDATE OF anchor SKIP LOCKED
                )
                SELECT l.id, s.slug, g.store_product_id, l.region_code, l.currency
                """ + CHEAPSHARK_DUE + """
                  AND s.slug IN (:sellers) AND g.store_product_id IN (SELECT store_product_id FROM batch)
                ORDER BY l.id FOR UPDATE OF l SKIP LOCKED
                """).param("sellers", sellers).param("now", now).param("limit", CheapSharkClient.MAX_GAME_IDS), now);
    }

    private List<Claim> lease(JdbcClient.StatementSpec query, OffsetDateTime now) {
        // PostgreSQL timestamps have microsecond precision. Use the same token on every subsequent check.
        OffsetDateTime deadline = now.plus(LEASE).truncatedTo(ChronoUnit.MICROS);
        var claims = readClaims(query, deadline);
        if (!claims.isEmpty()) {
            jdbc.sql("UPDATE listings SET next_check_at = :deadline WHERE id IN (:ids)")
                    .param("deadline", deadline).param("ids", claims.stream().map(Claim::id).toList()).update();
        }
        return claims;
    }

    private List<Claim> readClaims(JdbcClient.StatementSpec query, OffsetDateTime deadline) {
        return query.query((row, i) -> new Claim(row.getLong("id"),
                new ListingKey(row.getString("slug"), row.getString("store_product_id"), row.getString("region_code")),
                row.getString("currency"), deadline)).list();
    }

    /** One request's worth of claims, all from the same page and market, possibly across sellers. */
    List<Claim> stillWatched(List<Claim> batch, OffsetDateTime now) {
        if (batch.isEmpty()) {
            return List.of();
        }
        Claim first = batch.getFirst();
        // Leave enough time for a complete request; a later worker can reclaim the rest.
        if (!first.deadline().isAfter(now.plusSeconds(10))) {
            return List.of();
        }
        var query = jdbc.sql("SELECT l.id, s.slug, g.store_product_id, l.region_code, l.currency " + WATCHED + """
                  AND l.id IN (:ids) AND l.next_check_at = :deadline AND l.region_code = :region
                """).param("region", first.key().region())
                .param("ids", batch.stream().map(Claim::id).toList()).param("deadline", first.deadline());
        var active = Set.copyOf(readClaims(query, first.deadline()));
        return batch.stream().filter(active::contains).toList();
    }

    @Transactional
    void finish(Claim claim, ListingObservation observation, OffsetDateTime now, OffsetDateTime retryAfter) {
        finish(claim, observation, null, now, retryAfter);
    }

    @Transactional
    void finish(Claim claim, ListingObservation observation, String updatedUrl, OffsetDateTime now,
            OffsetDateTime retryAfter) {
        if (!claim.deadline().isAfter(now)) {
            return;
        }
        ListingKey key = claim.key();
        var locked = jdbc.sql("""
                SELECT l.id, l.url, l.currency, l.current_price, l.last_checked_at
                """ + WATCHED + """
                  AND s.slug = :store AND l.id = :id AND l.next_check_at = :deadline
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
            case PriceObservation price -> wishlist.updateLockedListing(previous, price,
                    updatedUrl == null ? previous.url() : updatedUrl);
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
