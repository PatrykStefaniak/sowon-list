package com.patryk.sowon_list;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
class SowonListApplicationTests {
    @Autowired
    private MockMvc mvc;

    @Autowired
    private JdbcClient jdbc;

    @Test
    void listsSupportedStoresInNameOrder() throws Exception {
        mvc.perform(get("/api/stores"))
                .andExpect(status().isOk())
                .andExpect(content().json("""
                        [
                          {"id":"epic-games","name":"Epic Games","baseUrl":"https://store.epicgames.com"},
                          {"id":"gog","name":"GOG","baseUrl":"https://www.gog.com"},
                          {"id":"steam","name":"Steam","baseUrl":"https://store.steampowered.com"}
                        ]
                        """, JsonCompareMode.STRICT));
    }

    @Test
    @Transactional
    void returnsAnEmptyJsonArrayWhenTheCatalogIsEmpty() throws Exception {
        // Shadow the real catalog with an empty table for this connection only.
        jdbc.sql("CREATE TEMP TABLE stores (LIKE stores) ON COMMIT DROP").update();

        mvc.perform(get("/api/stores"))
                .andExpect(status().isOk())
                .andExpect(content().json("[]"));
    }

    @Test
    @Transactional
    void tracksTheSameStoreProductSeparatelyByWishlistRegion() {
        long userId = jdbc.sql("INSERT INTO users (email, password_hash) VALUES (?, 'test') RETURNING id")
                .param(UUID.randomUUID() + "@example.test").query(Long.class).single();
        long gameId = jdbc.sql("INSERT INTO games (title) VALUES ('Regional pricing test') RETURNING id")
                .query(Long.class).single();
        jdbc.sql("INSERT INTO wishlist_items (user_id, game_id, region_code) VALUES (?, ?, 'ES')")
                .params(userId, gameId).update();

        BigDecimal spanishPrice = new BigDecimal("19.99");
        BigDecimal frenchPrice = new BigDecimal("24.99");
        long spanishListing = addListing(gameId, "ES", spanishPrice);
        long frenchListing = addListing(gameId, "FR", frenchPrice);

        jdbc.sql("""
                INSERT INTO price_history (listing_id, price, currency)
                SELECT id, current_price, currency FROM store_listings WHERE id IN (?, ?)
                """).params(spanishListing, frenchListing).update();

        assertThat(jdbc.sql("""
                SELECT l.id
                FROM wishlist_items w
                JOIN store_listings l ON l.game_id = w.game_id AND l.region_code = w.region_code
                WHERE w.user_id = ? AND w.game_id = ?
                """).params(userId, gameId).query(Long.class).list()).containsExactly(spanishListing);
        assertThat(jdbc.sql("SELECT price FROM price_history WHERE listing_id = ?")
                .param(spanishListing).query(BigDecimal.class).list()).containsExactly(spanishPrice);
        assertThat(jdbc.sql("SELECT price FROM price_history WHERE listing_id = ?")
                .param(frenchListing).query(BigDecimal.class).list()).containsExactly(frenchPrice);

        assertThatThrownBy(() -> addListing(gameId, "ES", spanishPrice)).isInstanceOf(DuplicateKeyException.class);
    }

    @Test
    @Transactional
    void rejectsMissingAndMalformedRegions() {
        long userId = jdbc.sql("INSERT INTO users (email, password_hash) VALUES (?, 'test') RETURNING id")
                .param(UUID.randomUUID() + "@example.test").query(Long.class).single();
        long gameId = jdbc.sql("INSERT INTO games (title) VALUES ('Region validation test') RETURNING id")
                .query(Long.class).single();

        for (String region : new String[] {null, "es", "EUR"}) {
            jdbc.sql("SAVEPOINT before_wishlist_insert").update();
            assertThatThrownBy(() -> jdbc.sql("INSERT INTO wishlist_items (user_id, game_id, region_code) VALUES (?, ?, ?)")
                    .params(userId, gameId, region).update()).isInstanceOf(DataIntegrityViolationException.class);
            jdbc.sql("ROLLBACK TO SAVEPOINT before_wishlist_insert").update();
            jdbc.sql("RELEASE SAVEPOINT before_wishlist_insert").update();

            jdbc.sql("SAVEPOINT before_listing_insert").update();
            assertThatThrownBy(() -> addListing(gameId, region, BigDecimal.TEN))
                    .isInstanceOf(DataIntegrityViolationException.class);
            jdbc.sql("ROLLBACK TO SAVEPOINT before_listing_insert").update();
            jdbc.sql("RELEASE SAVEPOINT before_listing_insert").update();
        }
    }

    private long addListing(long gameId, String region, BigDecimal price) {
        return jdbc.sql("""
                INSERT INTO store_listings (game_id, store_id, store_product_id, region_code, url, current_price, currency)
                VALUES (?, (SELECT id FROM stores WHERE slug = 'steam'), ?, ?, 'https://example.test/game', ?, 'EUR')
                RETURNING id
                """).params(gameId, "regional-pricing-test-" + gameId, region, price).query(Long.class).single();
    }
}
