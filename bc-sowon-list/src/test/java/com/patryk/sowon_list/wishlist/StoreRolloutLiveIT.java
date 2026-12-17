package com.patryk.sowon_list.wishlist;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.Clock;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import com.patryk.sowon_list.auth.PasswordAccounts.AccountPrincipal;
import com.patryk.sowon_list.cheapshark.CheapSharkClient;
import com.patryk.sowon_list.pricing.ListingKey;
import com.patryk.sowon_list.pricing.PricingMetrics;
import com.patryk.sowon_list.pricing.RegionalStores;
import com.patryk.sowon_list.store.StoreCatalogService;
import com.patryk.sowon_list.wishlist.WishlistController.AddItem;

/** Opt-in real storefront calls. Flyway creates a private schema, never the application's listings. */
@SpringBootTest(properties = {"sowon.steam.enabled=true", "sowon.gog.enabled=true",
        "sowon.pricing.refresh-enabled=false", "sowon.pricing.report-interval=PT24H"})
@DirtiesContext
class StoreRolloutLiveIT {
    private static final String SCHEMA = "rollout_" + UUID.randomUUID().toString().replace("-", "");

    @DynamicPropertySource
    static void isolate(DynamicPropertyRegistry properties) {
        properties.add("spring.flyway.default-schema", () -> SCHEMA);
        properties.add("spring.flyway.schemas", () -> SCHEMA);
        properties.add("spring.datasource.hikari.connection-init-sql", () -> "SET search_path TO " + SCHEMA);
    }

    @AfterAll
    static void cleanup(@Autowired JdbcClient jdbc) {
        jdbc.sql("DROP SCHEMA " + SCHEMA + " CASCADE").update();
    }

    @Autowired private JdbcClient jdbc;
    @Autowired private ApplicationContext context;
    @Autowired private RegionalStores stores;
    @Autowired private StoreCatalogService catalog;
    @Autowired private CheapSharkClient cheapShark;
    @Autowired private CheapSharkRefresh usRefresh;
    @Autowired private WishlistService service;
    @Autowired private WishlistRepository wishlist;
    @Autowired private ListingRefreshRepository listings;
    @Autowired private PricingMetrics metrics;

    @Test
    void steam() {
        direct("steam", "Portal 2", "620", "PL", "PLN");
    }

    @Test
    void gog() {
        direct("gog", "Cyberpunk 2077", "2093619782", "ES", "EUR");
    }

    private void direct(String store, String title, String product, String region, String currency) {
        var key = new ListingKey(store, product, region);
        var preview = stores.adapter(store, region).orElseThrow().search(title, region).stream()
                .filter(p -> p.key().equals(key)).findFirst().orElseThrow();
        assertThat(preview.currency()).isEqualTo(currency);
        verify(store, key, new AddItem(store, null, product, region, null), currency, preview.currentPrice());
    }

    @Test
    void usSeller() {
        var sellers = catalog.resolveCheapSharkProviderIds(List.of());
        assertThat(sellers).isNotEmpty();
        var deal = cheapShark.searchDeals("LEGO Batman", sellers, null).stream()
                .filter(d -> d.gameID().equals("612")).findFirst().orElseThrow();
        String store = CheapSharkClient.STORE_ID_PREFIX + deal.storeID();
        verify("cheapshark", new ListingKey(store, deal.gameID(), "US"),
                new AddItem(store, deal.dealID(), null, "US", null), "USD", deal.salePrice());
    }

    private void verify(String source, ListingKey key, AddItem item, String currency, BigDecimal price) {
        assertThat(jdbc.sql("SELECT current_schema()").query(String.class).single()).isEqualTo(SCHEMA);
        assertThat(context.getBeansOfType(PriceRefreshScheduler.class)).isEmpty();
        var first = account();
        var second = account();
        for (var user : List.of(first, second)) {
            var saved = service.add(user, List.of(item)).getFirst();
            assertThat(saved.productId()).isEqualTo(key.productId());
            assertThat(saved.currency()).isEqualTo(currency);
            assertThat(saved.currentPrice()).isEqualByComparingTo(price);
        }
        long id = jdbc.sql("""
                SELECT listing_id FROM wishlist_items WHERE user_id IN (?, ?)
                GROUP BY listing_id HAVING count(*) = 2
                """).params(first.id(), second.id()).query(Long.class).single();
        var before = wishlist.findItems(first.id()).getFirst();
        var worker = new PriceRefreshScheduler(stores, listings, usRefresh, Set.of(source), Clock.systemUTC());
        metrics.drain();
        makeDue(id);
        worker.poll();
        var refreshed = wishlist.findItems(second.id()).getFirst();
        assertThat(refreshed.lastCheckedAt()).isAfter(before.lastCheckedAt());
        assertThat(refreshed.currentPrice()).isEqualByComparingTo(price);
        assertThat(jdbc.sql("SELECT count(*) FROM price_history WHERE listing_id = ?")
                .param(id).query(Long.class).single()).isOne();
        assertThat(metrics.drain().get(source).requests()).isOne();
        service.delete(first, key);
        assertThat(wishlist.findItems(second.id())).containsExactly(refreshed);
        service.delete(second, key);
        makeDue(id);
        worker.poll();
        assertThat(metrics.drain().get(source).requests()).isZero();
    }

    private void makeDue(long id) {
        jdbc.sql("UPDATE listings SET next_check_at = now() - interval '1 minute' WHERE id = ?").param(id).update();
    }

    private AccountPrincipal account() {
        String email = UUID.randomUUID() + "@example.test";
        long id = jdbc.sql("INSERT INTO users (email, password_hash) VALUES (?, 'test') RETURNING id")
                .param(email).query(Long.class).single();
        return new AccountPrincipal(id, email, 0);
    }
}
