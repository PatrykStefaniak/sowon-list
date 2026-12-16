package com.patryk.sowon_list;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

@SpringBootTest(properties = {"sowon.steam.enabled=false", "sowon.gog.enabled=false"})
@AutoConfigureMockMvc
class SowonListApplicationTests {
    private static final String SHOPS = """
            [
              {"storeID":"1","storeName":"Steam","isActive":1,"images":{"logo":"/steam.png"}},
              {"storeID":"99","storeName":"Inactive","isActive":0},
              {"storeID":"7","storeName":"GOG","isActive":1},
              {"storeID":"13","storeName":"Uplay","isActive":0},
              {"storeID":"22","storeName":"Unknown to us","isActive":1},
              {"storeID":"3","storeName":"GreenManGaming","isActive":1},
              {"storeID":"2","storeName":"GamersGate","isActive":1}
            ]
            """;
    private static final String DEALS = """
            [
              {"dealID":"abc%3D","gameID":"42","title":"A+B & C","storeID":"2",
               "salePrice":"9.99","normalPrice":"20.00","savings":"50.05","thumb":"cover.png"},
              {"dealID":"xyz%3D","gameID":"43","title":"A+B & C 2","storeID":"2",
               "salePrice":"10.00","normalPrice":"20.00","savings":"50.0","steamRatingText":"Positive"}
            ]
            """;
    private static final AtomicInteger DEAL_CALLS = new AtomicInteger();
    private static final AtomicReference<String> LAST_DEAL_QUERY = new AtomicReference<>();
    private static final AtomicReference<String> LAST_USER_AGENT = new AtomicReference<>();
    private static final HttpServer CHEAP_SHARK = startCheapSharkStub();

    @Autowired
    private MockMvc mvc;

    @Autowired
    private JdbcClient jdbc;

    @DynamicPropertySource
    static void useCheapSharkStub(DynamicPropertyRegistry registry) {
        registry.add("sowon.cheapshark.base-url",
                () -> "http://127.0.0.1:" + CHEAP_SHARK.getAddress().getPort() + "/api/1.0");
    }

    @BeforeEach
    void resetDealRequests() {
        DEAL_CALLS.set(0);
    }

    @AfterAll
    static void stopCheapSharkStub() {
        CHEAP_SHARK.stop(0);
    }

    @Test
    void listsRegionalStoresAndOnlyAllowlistedActiveCheapSharkSellers() throws Exception {
        mvc.perform(get("/api/stores"))
                .andExpect(status().isOk())
                .andExpect(header().string("CheapShark-Catalog-Status", "fresh"))
                .andExpect(content().json("""
                        {
                          "regionalStores": [
                            {"id":"epic-games","name":"Epic Games Store","baseUrl":"https://store.epicgames.com","searchAvailable":false,"markets":{}},
                            {"id":"gog","name":"GOG","baseUrl":"https://www.gog.com","searchAvailable":false,"markets":{}},
                            {"id":"steam","name":"Steam","baseUrl":"https://store.steampowered.com","searchAvailable":false,"markets":{}}
                          ],
                          "usOnlyStores": [
                            {"id":"cheapshark:2","name":"GamersGate","region":"US"},
                            {"id":"cheapshark:3","name":"GreenManGaming","region":"US"}
                          ]
                        }
                        """, JsonCompareMode.STRICT));
    }

    @Test
    @Transactional
    void doesNotShowOrSearchCheapSharkWhenTheAllowlistIsEmpty() throws Exception {
        // Shadow the real catalog with an empty table for this connection only.
        jdbc.sql("CREATE TEMP TABLE stores (LIKE stores) ON COMMIT DROP").update();

        mvc.perform(get("/api/stores"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.regionalStores").isEmpty())
                .andExpect(jsonPath("$.usOnlyStores").isEmpty());
        mvc.perform(get("/api/deals/search").param("title", "Example").param("region", "US"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.deals").isEmpty());
        assertThat(DEAL_CALLS.get()).isZero();
    }

    @Test
    void searchesOnlySelectedCheapSharkStoresAndReportsRegionalStoresNotSearched() throws Exception {
        mvc.perform(get("/api/deals/search")
                        .param("title", "  A+B & C  ")
                        .param("region", "US")
                        .param("storeIds", "cheapshark:2", "gog", "cheapshark:3", "cheapshark:2")
                        .param("maxPrice", "9.99"))
                .andExpect(status().isOk())
                .andExpect(content().json("""
                        {
                          "deals": [{
                            "dealID":"abc%3D","gameID":"42","title":"A+B & C","storeID":"2",
                            "productId":"42","url":"https://www.cheapshark.com/redirect?dealID=abc%3D",
                            "storeId":"cheapshark:2","salePrice":9.99,"normalPrice":20.00,"savings":50,
                            "thumb":"cover.png","rating":null,"region":"US","currency":"USD"
                          }],
                          "unsearchedStores": [{"storeId":"gog","reason":"search_disabled"}]
                        }
                        """, JsonCompareMode.STRICT));

        assertThat(DEAL_CALLS.get()).isEqualTo(1);
        assertThat(LAST_DEAL_QUERY.get()).contains("title=A%2BB%20%26%20C", "pageSize=60", "sortBy=Price",
                "upperPrice=10");
        assertThat(URLDecoder.decode(LAST_DEAL_QUERY.get(), StandardCharsets.UTF_8)).contains("storeID=2,3");
        assertThat(LAST_USER_AGENT.get()).isEqualTo("SowonList/1.0 (wishlist app)");
    }

    @Test
    void searchesOnlyAllowedActiveSellersWhenUsStoreFilterIsOmitted() throws Exception {
        mvc.perform(get("/api/deals/search").param("title", "A+B & C").param("region", "US"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.deals.length()").value(2))
                .andExpect(jsonPath("$.unsearchedStores").isEmpty());

        assertThat(DEAL_CALLS.get()).isEqualTo(1);
        assertThat(URLDecoder.decode(LAST_DEAL_QUERY.get(), StandardCharsets.UTF_8)).contains("storeID=2,3");
    }

    @Test
    void neverSearchesCheapSharkForRegionalOnlyOrNonUsRequests() throws Exception {
        mvc.perform(get("/api/deals/search").param("title", "Example").param("region", "US")
                        .param("storeIds", "steam"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.deals").isEmpty())
                .andExpect(jsonPath("$.unsearchedStores[0].storeId").value("steam"));
        mvc.perform(get("/api/deals/search").param("title", "Example").param("region", "ES"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.deals").isEmpty())
                .andExpect(jsonPath("$.unsearchedStores.length()").value(3));

        assertThat(DEAL_CALLS.get()).isZero();
    }

    @Test
    void rejectsUnsupportedFiltersInsteadOfBroadeningTheSearch() throws Exception {
        mvc.perform(get("/api/deals/search").param("title", "Example").param("region", "PL")
                        .param("storeIds", "cheapshark:1"))
                .andExpect(status().isBadRequest());
        for (String id : new String[] {"", "unknown", "cheapshark:1", "cheapshark:13", "cheapshark:22", "cheapshark:2,3"}) {
            mvc.perform(get("/api/deals/search").param("title", "Example").param("region", "US")
                            .param("storeIds", id))
                    .andExpect(status().isBadRequest());
        }

        assertThat(DEAL_CALLS.get()).isZero();
    }

    @Test
    @Transactional
    void tracksTheSameStoreProductSeparatelyByWishlistRegion() {
        long userId = jdbc.sql("INSERT INTO users (email, password_hash) VALUES (?, 'test') RETURNING id")
                .param(UUID.randomUUID() + "@example.test").query(Long.class).single();
        long gameId = addGame();

        BigDecimal spanishPrice = new BigDecimal("19.99");
        BigDecimal frenchPrice = new BigDecimal("24.99");
        long spanishListing = addListing(gameId, "ES", spanishPrice);
        long frenchListing = addListing(gameId, "FR", frenchPrice);
        jdbc.sql("INSERT INTO wishlist_items (user_id, listing_id) VALUES (?, ?)")
                .params(userId, spanishListing).update();

        jdbc.sql("""
                INSERT INTO price_history (listing_id, price, currency)
                SELECT id, current_price, currency FROM listings WHERE id IN (?, ?)
                """).params(spanishListing, frenchListing).update();

        assertThat(jdbc.sql("""
                SELECT l.id
                FROM wishlist_items w
                JOIN listings l ON l.id = w.listing_id
                WHERE w.user_id = ? AND l.game_id = ?
                """).params(userId, gameId).query(Long.class).list()).containsExactly(spanishListing);
        assertThat(jdbc.sql("SELECT price FROM price_history WHERE listing_id = ?")
                .param(spanishListing).query(BigDecimal.class).list()).containsExactly(spanishPrice);
        assertThat(jdbc.sql("SELECT price FROM price_history WHERE listing_id = ?")
                .param(frenchListing).query(BigDecimal.class).list()).containsExactly(frenchPrice);

        jdbc.sql("DELETE FROM wishlist_items WHERE user_id = ? AND listing_id = ?").params(userId, spanishListing)
                .update();
        assertThat(jdbc.sql("SELECT id FROM listings WHERE game_id = ?").param(gameId).query(Long.class).list())
                .containsExactlyInAnyOrder(spanishListing, frenchListing);
        assertThat(jdbc.sql("SELECT price FROM price_history WHERE listing_id = ?")
                .param(spanishListing).query(BigDecimal.class).list()).containsExactly(spanishPrice);
        assertThatThrownBy(() -> addListing(gameId, "ES", spanishPrice)).isInstanceOf(DuplicateKeyException.class);
    }

    @Test
    @Transactional
    void rejectsMissingAndMalformedRegions() {
        long gameId = addGame();

        for (String region : new String[] {null, "es", "EUR"}) {
            jdbc.sql("SAVEPOINT before_listing_insert").update();
            assertThatThrownBy(() -> addListing(gameId, region, BigDecimal.TEN))
                    .isInstanceOf(DataIntegrityViolationException.class);
            jdbc.sql("ROLLBACK TO SAVEPOINT before_listing_insert").update();
            jdbc.sql("RELEASE SAVEPOINT before_listing_insert").update();
        }
    }

    private long addGame() {
        return jdbc.sql("""
                INSERT INTO games (store_id, store_product_id, title)
                VALUES ((SELECT id FROM stores WHERE slug = 'steam'), ?, 'Regional pricing test') RETURNING id
                """).param(UUID.randomUUID().toString()).query(Long.class).single();
    }

    private long addListing(long gameId, String region, BigDecimal price) {
        return jdbc.sql("""
                INSERT INTO listings (game_id, region_code, url, current_price, currency)
                VALUES (?, ?, 'https://example.test/game', ?, 'EUR')
                RETURNING id
                """).params(gameId, region, price).query(Long.class).single();
    }

    private static HttpServer startCheapSharkStub() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/api/1.0/stores", exchange -> sendJson(exchange, SHOPS));
            server.createContext("/api/1.0/deals", exchange -> {
                DEAL_CALLS.incrementAndGet();
                LAST_DEAL_QUERY.set(exchange.getRequestURI().getRawQuery());
                LAST_USER_AGENT.set(exchange.getRequestHeaders().getFirst("User-Agent"));
                sendJson(exchange, DEALS);
            });
            server.start();
            return server;
        } catch (IOException failure) {
            throw new UncheckedIOException(failure);
        }
    }

    private static void sendJson(HttpExchange exchange, String json) throws IOException {
        try (exchange) {
            byte[] body = json.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
        }
    }
}
