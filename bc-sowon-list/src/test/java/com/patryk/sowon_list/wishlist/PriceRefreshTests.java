package com.patryk.sowon_list.wishlist;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anySet;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.function.BiFunction;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.patryk.sowon_list.cheapshark.CheapSharkCatalog;
import com.patryk.sowon_list.cheapshark.CheapSharkClient;
import com.patryk.sowon_list.pricing.ListingKey;
import com.patryk.sowon_list.pricing.ListingObservation;
import com.patryk.sowon_list.pricing.PriceObservation;
import com.patryk.sowon_list.pricing.PricingMetrics;
import com.patryk.sowon_list.pricing.RegionalStoreAdapter;
import com.patryk.sowon_list.pricing.RegionalStores;
import com.patryk.sowon_list.pricing.StorefrontHttp;

@SpringBootTest(properties = {"sowon.pricing.refresh-enabled=true", "sowon.pricing.poll-interval=PT24H",
        "sowon.pricing.refresh-interval=PT12H", "sowon.steam.enabled=false", "sowon.gog.enabled=false"})
class PriceRefreshTests {
    private static final OffsetDateTime START = OffsetDateTime.parse("2026-12-17T12:00:00Z");
    private static final Map<String, String> MARKETS = Map.of("PL", "PLN", "ES", "EUR");

    @Autowired private JdbcClient jdbc;
    @Autowired private ListingRefreshRepository listings;
    @Autowired private WishlistRepository wishlist;
    @Autowired private PricingReport report;
    @Autowired private PricingMetrics metrics;
    @Autowired private PlatformTransactionManager transactions;

    // Committed fixtures under a unique store let independent transactions race without touching real listings.
    private final String store = "test-" + UUID.randomUUID();
    private final RegionalStores registry = mock(RegionalStores.class);
    private final RegionalStoreAdapter adapter = mock(RegionalStoreAdapter.class);
    private final CheapSharkCatalog catalog = mock(CheapSharkCatalog.class);
    private final CheapSharkClient client = mock(CheapSharkClient.class);
    private final List<Long> fixtureStores = new ArrayList<>();
    private CheapSharkRefresh cheapShark;
    private final Clock clock = mock(Clock.class);
    private final List<Request> requests = new ArrayList<>();
    private OffsetDateTime now = START;
    private PriceRefreshScheduler worker;
    private long storeId;
    private BiFunction<Set<String>, String, List<? extends ListingObservation>> reply =
            (ids, region) -> ids.stream().map(id -> price(id, region, 10)).toList();

    @BeforeEach
    void prepare() {
        storeId = fixtureStore(store);
        when(clock.instant()).thenAnswer(call -> now.toInstant());
        when(clock.getZone()).thenReturn(ZoneOffset.UTC);
        when(registry.activeMarkets(store)).thenReturn(MARKETS);
        when(adapter.storeId()).thenReturn(store);
        when(adapter.refreshBatchSize()).thenReturn(3);
        MARKETS.keySet().forEach(region -> when(registry.adapter(store, region)).thenReturn(Optional.of(adapter)));
        doAnswer(call -> {
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            Set<String> ids = call.getArgument(0);
            String region = call.getArgument(1);
            requests.add(new Request(region, ids));
            return reply.apply(ids, region);
        }).when(adapter).refresh(anySet(), anyString());
        cheapShark = new CheapSharkRefresh(listings, catalog, client);
        worker = new PriceRefreshScheduler(registry, listings, cheapShark, Set.of(store), clock);
    }

    private long fixtureStore(String slug) {
        long id = jdbc.sql("INSERT INTO stores (slug, name, source) VALUES (?, ?, 'regional') RETURNING id")
                .params(slug, slug).query(Long.class).single();
        fixtureStores.add(id);
        return id;
    }

    @AfterEach
    void cleanup() {
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            jdbc.sql("DELETE FROM users WHERE email LIKE ?").param(store + "-%@example.test").update();
            jdbc.sql("""
                    DELETE FROM price_history p USING listings l, games g
                    WHERE p.listing_id = l.id AND l.game_id = g.id AND g.store_id IN (:ids)
                    """).param("ids", fixtureStores).update();
            jdbc.sql("DELETE FROM listings l USING games g WHERE l.game_id = g.id AND g.store_id IN (:ids)")
                    .param("ids", fixtureStores).update();
            jdbc.sql("DELETE FROM games WHERE store_id IN (:ids)").param("ids", fixtureStores).update();
            jdbc.sql("DELETE FROM stores WHERE id IN (:ids)").param("ids", fixtureStores).update();
        });
    }

    @Test
    void sharesOneCheckAcrossFiveHundredWatchersAndBatchesOnlyWithinMarkets() {
        long shared = listing("1", "PL", 500);
        listing("2", "PL", 1);
        listing("1", "ES", 1);
        long unwatched = listing("3", "PL", 0);
        long unsupported = listing("4", "ZZ", 1);
        worker.poll();
        worker.poll();
        assertThat(requests).containsExactly(new Request("PL", Set.of("1", "2")), new Request("ES", Set.of("1")));
        assertThat(state(shared)).isEqualTo(new State("10.00", true, START, START.plusHours(12)));
        assertThat(history(shared)).containsExactly("10.00");
        assertThat(state(unwatched).next()).isEqualTo(START);
        assertThat(state(unsupported).next()).isEqualTo(START);
        now = START.plusHours(12);
        worker.poll();
        assertThat(state(shared).checked()).isEqualTo(now);
        assertThat(history(shared)).containsExactly("10.00");
    }

    @Test
    void directWorkerSkipsDisabledOrExcludedStoresAndNeverClaimsCheapShark() {
        long id = listing("1", "PL", 1);
        new PriceRefreshScheduler(registry, listings, cheapShark, Set.of(), clock).poll();
        jdbc.sql("UPDATE stores SET enabled = false WHERE id = ?").param(storeId).update();
        worker.poll();
        jdbc.sql("UPDATE stores SET enabled = true WHERE id = ?").param(storeId).update();
        when(registry.activeMarkets(store)).thenReturn(Map.of());
        worker.poll();
        assertThat(requests).isEmpty();
        assertThat(state(id).next()).isEqualTo(START);
        String slug = "cheapshark:" + (9000000000L + storeId);
        jdbc.sql("UPDATE stores SET slug = ?, source = 'cheapshark' WHERE id = ?").params(slug, storeId).update();
        assertThat(listings.claim(slug, MARKETS.keySet(), now)).isEmpty();
        verifyNoInteractions(catalog, client);
    }

    @Test
    @ExtendWith(OutputCaptureExtension.class)
    void reportsOnlyAggregatesAndDoesNotMutateTheQueue(CapturedOutput output) {
        String seller = cheapSharkSeller(storeId);
        long watched = listing("983112377", "US", 2);
        State before = state(watched);
        metrics.steam.request(() -> "sensitive title");
        metrics.gog.blocked();
        report.report();
        assertThat(output.getOut()).contains("Pricing source=steam Snapshot[requests=1",
                "Pricing source=gog", "blocked=1", "Pricing source=cheapshark",
                "Backlog[store=" + seller + ", watched=1")
                .doesNotContain("sensitive title", "983112377", "@example.test");
        assertThat(state(watched)).isEqualTo(before);
        assertThat(metrics.drain().get("steam").requests()).isZero();
    }

    @Test
    void backlogCountsListingsNotWatchersAndDistinguishesRetriesFromDueChecks() {
        String seller = cheapSharkSeller(storeId);
        long watched = listing("612", "US", 10);
        listing("111", "US", 0);
        long retry = listing("222", "US", 1);
        jdbc.sql("UPDATE listings SET next_check_at = ?, last_checked_at = ? WHERE id = ?")
                .params(START.plusHours(1), START.minusDays(1), retry).update();
        long fresh = listing("333", "US", 1);
        jdbc.sql("UPDATE listings SET next_check_at = ?, last_checked_at = ? WHERE id = ?")
                .params(START.plusHours(12), START, fresh).update();
        now = START.plusMinutes(5);
        assertThat(listings.backlog(now, now.minusHours(12)))
                .contains(new ListingRefreshRepository.Backlog(seller, 3, 1, 2, 300));
        jdbc.sql("DELETE FROM wishlist_items WHERE listing_id = ?").param(watched).update();
        assertThat(listings.backlog(now, now.minusHours(12)))
                .contains(new ListingRefreshRepository.Backlog(seller, 2, 0, 1, 0));
        jdbc.sql("UPDATE stores SET enabled = false WHERE id = ?").param(storeId).update();
        assertThat(listings.backlog(now, now.minusHours(12))).noneMatch(row -> row.store().equals(seller));
    }

    @Test
    void cheapSharkBatchesWatchedUsSellersAndUpdatesRedirectsWithoutDuplicatingHistory() {
        long otherStore = fixtureStore(store + "-second");
        String first = cheapSharkSeller(storeId);
        String second = cheapSharkSeller(otherStore);
        long shared = listing("612", "US", 10);
        long other = listing(otherStore, "612", "US", 1);
        long unwatched = listing("128", "US", 0);
        long wrongMarket = listing("612", "PL", 1);
        long wrongCurrency = listing("129", "US", 1);
        jdbc.sql("UPDATE listings SET currency = 'EUR' WHERE id = ?").param(wrongCurrency).update();
        worker.poll();
        verifyNoInteractions(catalog, client);
        enableCheapShark(first, second);
        var a = new ListingKey(first, "612", "US");
        var b = new ListingKey(second, "612", "US");
        var batches = new ArrayList<Set<ListingKey>>();
        when(client.lookupGames(anySet())).thenAnswer(call -> {
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            batches.add(call.getArgument(0));
            assertThat(listings.claimCheapShark(Set.of(first, second), now)).isEmpty();
            return switch (batches.size()) {
                case 1 -> Map.of(a, quote(a, 5, "old"), b, quote(b, 10, "other"));
                case 2 -> Map.of(a, quote(a, 5, "new")); // Missing seller is not a delisting.
                default -> {
                    jdbc.sql("DELETE FROM wishlist_items WHERE listing_id = ?").param(other).update();
                    yield Map.of(a, quote(a, 4, "sale"), b, quote(b, 2, "gone"));
                }
            };
        });
        worker.poll();
        worker.poll();
        assertThat(batches).containsExactly(Set.of(a, b));
        assertThat(state(shared)).isEqualTo(new State("5.00", true, START, START.plusHours(12)));
        assertThat(history(other)).containsExactly("10.00");
        for (long id : List.of(unwatched, wrongMarket, wrongCurrency)) {
            assertThat(state(id).next()).isEqualTo(START);
        }
        now = START.plusHours(12);
        worker.poll();
        assertThat(url(shared)).isEqualTo(CheapSharkClient.redirectUrl("new"));
        assertThat(history(shared)).containsExactly("5.00");
        assertThat(state(other).checked()).isEqualTo(START);
        assertThat(state(other).next()).isBetween(now.plusMinutes(5), now.plusMinutes(6));
        assertThat(url(other)).isEqualTo(CheapSharkClient.redirectUrl("other"));
        now = now.plusHours(12);
        worker.poll();
        assertThat(history(shared)).containsExactly("5.00", "4.00");
        assertThat(history(other)).containsExactly("10.00");
        jdbc.sql("DELETE FROM wishlist_items WHERE listing_id = ?").param(shared).update();
        now = now.plusHours(12);
        worker.poll();
        assertThat(batches).hasSize(3);
    }

    @Test
    void cheapSharkRequiresActiveEnabledSellersAndHonorsCooldown() {
        String seller = cheapSharkSeller(storeId);
        long id = listing("612", "US", 1);
        enableCheapShark();
        worker.poll();
        enableCheapShark(seller);
        jdbc.sql("UPDATE stores SET enabled = false WHERE id = ?").param(storeId).update();
        worker.poll();
        verifyNoInteractions(client);
        assertThat(state(id).next()).isEqualTo(START);
        jdbc.sql("UPDATE stores SET enabled = true WHERE id = ?").param(storeId).update();
        var deadline = now.plusHours(2);
        when(client.lookupGames(anySet())).thenThrow(new Failure(HttpStatus.SERVICE_UNAVAILABLE, deadline));
        worker.poll();
        assertThat(state(id).next()).isBetween(deadline, deadline.plusMinutes(1));
        assertThat(state(id).checked()).isNull();
        assertThat(history(id)).isEmpty();
    }

    @Test
    void cheapSharkSkipsTheWholeGameWhenAnotherWorkerHoldsItsFirstSeller() {
        long otherStore = fixtureStore(store + "-second");
        var sellers = Set.of(cheapSharkSeller(storeId), cheapSharkSeller(otherStore));
        long first = listing("612", "US", 1);
        listing(otherStore, "612", "US", 1);
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            jdbc.sql("SELECT id FROM listings WHERE id = ? FOR UPDATE").param(first).query(Long.class).single();
            var other = CompletableFuture.supplyAsync(() -> listings.claimCheapShark(sellers, now));
            assertThat(other.orTimeout(3, TimeUnit.SECONDS).join()).isEmpty();
        });
        assertThat(listings.claimCheapShark(sellers, now)).hasSize(2);
    }

    @Test
    void cheapSharkDoesNotEvenRequestTheCatalogWhenIdle() {
        var idle = mock(ListingRefreshRepository.class);
        new CheapSharkRefresh(idle, catalog, client).poll(clock);
        verifyNoInteractions(catalog, client);
    }

    @Test
    void cheapSharkLimitsDistinctGamesRatherThanSellers() {
        long otherStore = fixtureStore(store + "-second");
        var sellers = Set.of(cheapSharkSeller(storeId), cheapSharkSeller(otherStore));
        for (int i = 1; i <= 26; i++) {
            listing(String.valueOf(i), "US", 1);
        }
        listing(otherStore, "1", "US", 1);
        var page = listings.claimCheapShark(sellers, now);
        assertThat(page).hasSize(26);
        assertThat(page.stream().map(claim -> claim.key().productId()).distinct()).hasSize(25);
        assertThat(listings.claimCheapShark(sellers, now)).singleElement()
                .satisfies(claim -> assertThat(claim.key().productId()).isEqualTo("26"));
    }

    private String cheapSharkSeller(long id) {
        String slug = "cheapshark:" + (9000000000L + id);
        jdbc.sql("UPDATE stores SET slug = ?, source = 'cheapshark' WHERE id = ?").params(slug, id).update();
        return slug;
    }

    private void enableCheapShark(String... sellers) {
        var entries = List.of(sellers).stream().map(s -> new CheapSharkCatalog.StoreEntry(s, s, "US")).toList();
        when(catalog.snapshot()).thenReturn(new CheapSharkCatalog.Snapshot(entries, CheapSharkCatalog.Status.FRESH, null));
        worker = new PriceRefreshScheduler(registry, listings, cheapShark, Set.of("cheapshark"), clock);
    }

    private CheapSharkClient.Quote quote(ListingKey key, int price, String dealId) {
        return new CheapSharkClient.Quote(new PriceObservation(key, "USD", BigDecimal.valueOf(price), now),
                CheapSharkClient.redirectUrl(dealId));
    }

    private String url(long id) {
        return jdbc.sql("SELECT url FROM listings WHERE id = ?").param(id).query(String.class).single();
    }

    @Test
    void limitsThePageAndRechecksDemandBeforeEachRequestAndWrite() {
        when(adapter.refreshBatchSize()).thenReturn(1);
        long first = listing("1", "PL", 1);
        long second = listing("2", "PL", 1);
        for (int i = 3; i <= 9; i++) {
            listing(String.valueOf(i), "PL", 1);
        }
        reply = (ids, region) -> {
            if (ids.contains("1")) {
                jdbc.sql("DELETE FROM wishlist_items WHERE listing_id IN (?, ?)").params(first, second).update();
            }
            return List.of(price(ids.iterator().next(), region, 1));
        };
        worker.poll();
        assertThat(requests).hasSize(7).doesNotContain(new Request("PL", Set.of("2")), new Request("PL", Set.of("9")));
        assertThat(history(first)).isEmpty();
        assertThat(history(second)).isEmpty();
        worker.poll();
        assertThat(requests.getLast()).isEqualTo(new Request("PL", Set.of("9")));
    }

    @Test
    void workersSkipLockedRowsAndAbandonedLeasesExpire() {
        long id = listing("1", "PL", 1);
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            jdbc.sql("SELECT id FROM listings WHERE id = ? FOR UPDATE").param(id).query(Long.class).single();
            var other = CompletableFuture.supplyAsync(() -> listings.claim(store, MARKETS.keySet(), now));
            assertThat(other.orTimeout(3, TimeUnit.SECONDS).join()).isEmpty();
        });
        var claim = listings.claim(store, MARKETS.keySet(), now).getFirst();
        worker.poll();
        assertThat(requests).isEmpty();
        now = claim.deadline();
        listings.finish(claim, price("1", "PL", 5), now, null);
        assertThat(history(id)).isEmpty();
        worker.poll();
        assertThat(history(id)).containsExactly("10.00");
    }

    @Test
    void overlappingWorkersDoNotFetchTheSameClaimAndExpiredResultsAreDiscarded() {
        long id = listing("1", "PL", 1);
        var started = new CompletableFuture<Void>();
        var release = new CompletableFuture<Void>();
        reply = (ids, region) -> {
            started.complete(null);
            release.orTimeout(5, TimeUnit.SECONDS).join();
            return List.of(price("1", region, 20));
        };
        var firstWorker = CompletableFuture.runAsync(worker::poll);
        try {
            started.orTimeout(5, TimeUnit.SECONDS).join();
            var otherWorker = new PriceRefreshScheduler(registry, listings, cheapShark, Set.of(store), clock);
            otherWorker.poll();
            assertThat(requests).hasSize(1);
            now = now.plusMinutes(3);
            reply = (ids, region) -> List.of(price("1", region, 12));
            otherWorker.poll();
        } finally {
            release.complete(null);
            firstWorker.orTimeout(5, TimeUnit.SECONDS).join();
        }
        assertThat(requests).hasSize(2);
        assertThat(history(id)).containsExactly("12.00");
    }

    @Test
    void discardsAResponseIfTheStoreWasDisabledWhileFetching() {
        long id = listing("1", "PL", 1);
        reply = (ids, region) -> {
            jdbc.sql("UPDATE stores SET enabled = false WHERE id = ?").param(storeId).update();
            return List.of(price("1", region, 10));
        };
        worker.poll();
        assertThat(state(id).checked()).isNull();
        assertThat(history(id)).isEmpty();
    }

    @Test
    void newAddDuringLookupSupersedesTheClaimEvenIfItsResponseArrivesFirst() {
        long id = listing("1", "PL", 1);
        reply = (ids, region) -> {
            long gameId = jdbc.sql("SELECT game_id FROM listings WHERE id = ?").param(id).query(Long.class).single();
            new TransactionTemplate(transactions).executeWithoutResult(status ->
                    wishlist.saveListing(gameId, price("1", region, 15), "https://example.test/updated"));
            now = now.plusSeconds(1);
            return List.of(price("1", region, 1));
        };
        worker.poll();
        assertThat(history(id)).containsExactly("15.00");
        assertThat(state(id).next()).isEqualTo(START.plusHours(12));
    }

    @Test
    void handlesPartialResponsesAndRetriesAmbiguousPricesWithoutErasingThem() {
        long valid = listing("1", "PL", 1);
        long absent = listing("2", "PL", 1);
        long mismatched = listing("3", "PL", 1);
        worker.poll();
        now = START.plusHours(12);
        reply = (ids, region) -> List.of(price("1", region, 0),
                new PriceObservation(new ListingKey(store, "3", region), "USD", BigDecimal.ONE, now));
        worker.poll();
        assertThat(history(valid)).containsExactly("10.00", "0.00");
        for (long id : List.of(absent, mismatched)) {
            State row = state(id);
            assertThat(row.price()).isEqualTo("10.00");
            assertThat(row.available()).isTrue();
            assertThat(row.checked()).isEqualTo(START);
            assertThat(row.next()).isBetween(now.plusMinutes(5), now.plusMinutes(6));
            assertThat(history(id)).containsExactly("10.00");
        }
    }

    @Test
    void retriesStalePricesAndTimeoutsWithIncreasingDelayAndRespectsStoreCooldown() {
        long id = listing("1", "PL", 1);
        listing("2", "ES", 1);
        worker.poll();
        now = START.plusHours(12);
        reply = (ids, region) -> List.of(new PriceObservation(new ListingKey(store, "1", "PL"),
                "PLN", BigDecimal.ZERO, START.minusMinutes(1)));
        worker.poll();
        now = state(id).next();
        reply = (ids, region) -> { throw new Failure(HttpStatus.GATEWAY_TIMEOUT, null); };
        worker.poll();
        assertThat(state(id).next()).isBetween(now.plusMinutes(10), now.plusMinutes(12));
        now = now.plusHours(1);
        requests.clear();
        var deadline = now.plusHours(2);
        reply = (ids, region) -> { throw new Failure(HttpStatus.SERVICE_UNAVAILABLE, deadline); };
        worker.poll();
        assertThat(requests).hasSize(1);
        assertThat(state(id).next()).isBetween(deadline, deadline.plusMinutes(1));
        assertThat(state(id).checked()).isEqualTo(START);
        assertThat(history(id)).containsExactly("10.00");
    }

    @Test
    void onlyExplicitUnavailabilityDisablesAListingAndRecoveryKeepsItsHistory() {
        long id = listing("1", "PL", 1);
        worker.poll();
        now = START.plusHours(12);
        reply = (ids, region) -> List.of(new ListingObservation.Unavailable(new ListingKey(store, "1", region), now));
        worker.poll();
        assertThat(state(id)).isEqualTo(new State("10.00", false, now, now.plusHours(12)));
        now = now.plusHours(12);
        reply = (ids, region) -> List.of(price("1", region, 9));
        worker.poll();
        assertThat(state(id).available()).isTrue();
        assertThat(history(id)).containsExactly("10.00", "9.00");
    }

    private long listing(String id, String region, int watchers) {
        return listing(storeId, id, region, watchers);
    }

    private long listing(long seller, String id, String region, int watchers) {
        long game = jdbc.sql("""
                INSERT INTO games(store_id, store_product_id, title) VALUES (?, ?, 'Refresh fixture')
                ON CONFLICT (store_id, store_product_id) DO UPDATE SET title = EXCLUDED.title RETURNING id
                """).params(seller, id).query(Long.class).single();
        long listing = jdbc.sql("""
                INSERT INTO listings(game_id, region_code, url, currency, next_check_at)
                VALUES (?, ?, 'https://example.test/game', ?, ?) RETURNING id
                """).params(game, region, MARKETS.getOrDefault(region, "USD"), START).query(Long.class).single();
        jdbc.sql("""
                WITH watchers AS (
                    INSERT INTO users(email, password_hash)
                    SELECT :prefix || n || '@example.test', 'test' FROM generate_series(1, :count) n RETURNING id
                )
                INSERT INTO wishlist_items(user_id, listing_id) SELECT id, :listing FROM watchers
                """).param("prefix", store + "-" + listing + "-").param("count", watchers).param("listing", listing).update();
        return listing;
    }

    private PriceObservation price(String id, String region, int price) {
        return new PriceObservation(new ListingKey(store, id, region), MARKETS.get(region), BigDecimal.valueOf(price), now);
    }

    private State state(long id) {
        return jdbc.sql("SELECT current_price, is_available, last_checked_at, next_check_at FROM listings WHERE id = ?")
                .param(id).query((row, i) -> new State(row.getString(1), row.getBoolean(2),
                        row.getObject(3, OffsetDateTime.class), row.getObject(4, OffsetDateTime.class))).single();
    }

    private List<String> history(long id) {
        return jdbc.sql("SELECT price FROM price_history WHERE listing_id = ? ORDER BY id")
                .param(id).query(String.class).list();
    }

    private record State(String price, boolean available, OffsetDateTime checked, OffsetDateTime next) {}
    private record Request(String region, Set<String> ids) {}

    private static final class Failure extends StorefrontHttp.Unavailable {
        Failure(HttpStatus status, OffsetDateTime deadline) {
            super("Test failure", status, deadline == null ? null : deadline.toInstant(), null);
        }
    }
}
