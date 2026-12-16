package com.patryk.sowon_list.pricing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import com.patryk.sowon_list.cheapshark.CheapSharkCatalog;
import com.patryk.sowon_list.cheapshark.CheapSharkCatalog.Snapshot;
import com.patryk.sowon_list.cheapshark.CheapSharkCatalog.Status;
import com.patryk.sowon_list.cheapshark.CheapSharkCatalog.StoreEntry;
import com.patryk.sowon_list.cheapshark.CheapSharkClient;
import com.patryk.sowon_list.cheapshark.CheapSharkClient.Deal;
import com.patryk.sowon_list.pricing.RegionalStoreAdapter.SearchPreview;
import com.patryk.sowon_list.pricing.StorefrontHttp.Unavailable;

@SpringBootTest(properties = {"sowon.steam.enabled=false", "sowon.gog.enabled=false"})
@AutoConfigureMockMvc
@Transactional
class RegionalSearchTests {
    @TestConfiguration
    static class Adapters {
        @Bean
        RegionalStoreAdapter steam() {
            return adapter("steam");
        }

        @Bean
        RegionalStoreAdapter gog() {
            return adapter("gog");
        }

        private RegionalStoreAdapter adapter(String slug) {
            var adapter = mock(RegionalStoreAdapter.class);
            when(adapter.storeId()).thenReturn(slug);
            return adapter;
        }
    }

    @Autowired @Qualifier("steam")
    private RegionalStoreAdapter steam;
    @Autowired @Qualifier("gog")
    private RegionalStoreAdapter gog;
    @MockitoBean
    private CheapSharkClient cheapShark;
    @MockitoBean
    private CheapSharkCatalog catalog;
    @Autowired
    private MockMvc mvc;
    @Autowired
    private JdbcClient jdbc;

    @BeforeEach
    void prepare() {
        reset(steam, gog);
        when(steam.storeId()).thenReturn("steam");
        when(gog.storeId()).thenReturn("gog");
        when(catalog.snapshot()).thenReturn(new Snapshot(
                List.of(new StoreEntry("cheapshark:2", "GamersGate", "US")), Status.FRESH, null));
    }

    @Test
    void catalogReportsEnabledAdapterMarketsNotTheHasApiFlag() throws Exception {
        mvc.perform(get("/api/stores")).andExpect(status().isOk())
                .andExpect(jsonPath("$.regionalStores[0].id").value("epic-games"))
                .andExpect(jsonPath("$.regionalStores[0].searchAvailable").value(false))
                .andExpect(jsonPath("$.regionalStores[0].markets").isEmpty())
                .andExpect(jsonPath("$.regionalStores[1].id").value("gog"))
                .andExpect(jsonPath("$.regionalStores[1].searchAvailable").value(true))
                .andExpect(jsonPath("$.regionalStores[1].markets.GB").value("GBP"))
                .andExpect(jsonPath("$.regionalStores[2].markets.BR").value("BRL"))
                .andExpect(jsonPath("$.regionalStores[2].markets.JP").value("JPY"));
        verifyNoInteractions(steam, gog);
    }

    @Test
    void searchesRegionalStoresInParallelWithoutPersistingPreviews() throws Exception {
        var before = counts();
        var started = new CountDownLatch(2);
        for (String slug : List.of("steam", "gog")) {
            when((slug.equals("steam") ? steam : gog).search("Game", "PL")).thenAnswer(call -> {
                started.countDown();
                assertThat(started.await(3, TimeUnit.SECONDS)).isTrue();
                return List.of(offer(slug, "PL", "19.99"));
            });
        }
        mvc.perform(search("PL")).andExpect(status().isOk())
                .andExpect(jsonPath("$.deals.length()").value(2))
                .andExpect(jsonPath("$.deals[0].storeId").value("gog"))
                .andExpect(jsonPath("$.deals[0].productId").value("42"))
                .andExpect(jsonPath("$.deals[0].url").value("https://example.test/gog/42"))
                .andExpect(jsonPath("$.deals[0].currency").value("PLN"))
                .andExpect(jsonPath("$.deals[0].region").value("PL"))
                .andExpect(jsonPath("$.deals[0].dealID").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.deals[0].gameID").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.deals[0].storeID").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.deals[1].storeId").value("steam"))
                .andExpect(jsonPath("$.unsearchedStores[0].storeId").value("epic-games"))
                .andExpect(jsonPath("$.unsearchedStores[0].reason").value("search_not_implemented"));
        verifyNoInteractions(catalog, cheapShark);
        assertThat(counts()).isEqualTo(before);
    }

    @Test
    void mergesUnfilteredUsSearchAndPreservesOnlyRealProviderIds() throws Exception {
        when(steam.search("Game", "US")).thenReturn(List.of(offer("steam", "US", "7.00")));
        when(gog.search("Game", "US")).thenReturn(List.of(offer("gog", "US", "9.50")));
        when(cheapShark.searchDeals("Game", List.of("2"), null)).thenReturn(List.of(
                new Deal("abc%2B%3D", "42", "Game", "2", new BigDecimal("8.50"), BigDecimal.TEN,
                        new BigDecimal("15"), null, null)));
        mvc.perform(search("US")).andExpect(status().isOk())
                .andExpect(jsonPath("$.deals.length()").value(3))
                .andExpect(jsonPath("$.deals[0].storeId").value("steam"))
                .andExpect(jsonPath("$.deals[1].storeId").value("cheapshark:2"))
                .andExpect(jsonPath("$.deals[1].dealID").value("abc%2B%3D"))
                .andExpect(jsonPath("$.deals[1].productId").value("42"))
                .andExpect(jsonPath("$.deals[1].url").value("https://www.cheapshark.com/redirect?dealID=abc%2B%3D"))
                .andExpect(jsonPath("$.deals[2].storeId").value("gog"));
    }

    @Test
    void directOnlyUsSearchDeduplicatesStoresWithoutCheckingCheapShark() throws Exception {
        when(steam.search("Game", "US")).thenReturn(List.of(offer("steam", "US", "9.99")));
        mvc.perform(search("US", "steam", "steam").param("maxPrice", "9.99"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.deals.length()").value(1));
        verify(steam).search("Game", "US");
        verifyNoInteractions(catalog, cheapShark, gog);
    }

    @Test
    void appliesInclusiveCapsInTheSelectedMarketIncludingYen() throws Exception {
        when(steam.search("Game", "JP")).thenReturn(List.of(offer("steam", "JP", "1400")));
        when(gog.search("Game", "JP")).thenReturn(List.of(offer("gog", "JP", "1401")));
        mvc.perform(search("JP").param("maxPrice", "1400")).andExpect(status().isOk())
                .andExpect(jsonPath("$.deals.length()").value(1))
                .andExpect(jsonPath("$.deals[0].salePrice").value(1400));
        mvc.perform(search("JP").param("maxPrice", "-1")).andExpect(status().isBadRequest());
        mvc.perform(search("US").param("maxPrice", "1001")).andExpect(status().isBadRequest());
    }

    @Test
    void rejectsDisabledOrIncompatibleSelectionsBeforeAnyProviderSearch() throws Exception {
        jdbc.sql("UPDATE stores SET enabled = false WHERE slug = 'gog'").update();
        mvc.perform(search("PL", "steam", "gog")).andExpect(status().isBadRequest());
        mvc.perform(search("ZZ", "steam")).andExpect(status().isBadRequest());
        mvc.perform(search("PL", "steam", "cheapshark:2")).andExpect(status().isBadRequest());
        mvc.perform(search("ZZ")).andExpect(status().isOk())
                .andExpect(jsonPath("$.unsearchedStores.length()").value(2))
                .andExpect(jsonPath("$.unsearchedStores[1].reason").value("unsupported_region"));
        verifyNoInteractions(steam, gog, catalog, cheapShark);
    }

    @Test
    void successfulEmptySearchIsNotAnOutage() throws Exception {
        when(steam.search("Game", "GB")).thenThrow(StorefrontHttp.badResponse());
        mvc.perform(search("GB", "steam", "gog")).andExpect(status().isOk())
                .andExpect(jsonPath("$.deals").isEmpty())
                .andExpect(jsonPath("$.unsearchedStores[0].storeId").value("steam"))
                .andExpect(jsonPath("$.unsearchedStores[0].reason").value("upstream_error"));
        mvc.perform(search("GB", "steam")).andExpect(status().isBadGateway());
    }

    @Test
    void neverReturnsAnotherMarketsQuoteAndKeepsTheOtherStore() throws Exception {
        when(steam.search("Game", "PL")).thenReturn(List.of(offer("steam", "US", "1.00")));
        when(gog.search("Game", "PL")).thenReturn(List.of(offer("gog", "PL", "99.99")));
        mvc.perform(search("PL", "gog", "steam")).andExpect(status().isOk())
                .andExpect(jsonPath("$.deals.length()").value(1))
                .andExpect(jsonPath("$.deals[0].storeId").value("gog"))
                .andExpect(jsonPath("$.unsearchedStores[0].storeId").value("steam"))
                .andExpect(jsonPath("$.unsearchedStores[0].reason").value("upstream_error"));
    }

    @Test
    void cheapSharkCatalogOutageDoesNotDiscardDirectResults() throws Exception {
        var failure = mock(CheapSharkClient.UnavailableException.class);
        when(failure.status()).thenReturn(HttpStatus.GATEWAY_TIMEOUT);
        when(catalog.snapshot()).thenReturn(new Snapshot(List.of(), Status.UNAVAILABLE, failure));
        when(gog.search("Game", "US")).thenReturn(List.of(offer("gog", "US", "12")));
        mvc.perform(search("US", "gog", "cheapshark:2")).andExpect(status().isOk())
                .andExpect(jsonPath("$.deals[0].storeId").value("gog"))
                .andExpect(jsonPath("$.unsearchedStores[0].storeId").value("cheapshark:2"))
                .andExpect(jsonPath("$.unsearchedStores[0].reason").value("timeout"));
        verifyNoInteractions(cheapShark, steam);
    }

    @Test
    void returnsTimeoutOrLongestCooldownIfAllAttemptedProvidersFail() throws Exception {
        when(steam.search("Game", "PL")).thenThrow(new Unavailable(HttpStatus.GATEWAY_TIMEOUT, null, null));
        when(gog.search("Game", "PL")).thenThrow(
                new Unavailable(HttpStatus.SERVICE_UNAVAILABLE, Instant.now().plusSeconds(120), null));
        mvc.perform(search("PL", "steam")).andExpect(status().isGatewayTimeout());
        mvc.perform(search("PL")).andExpect(status().isServiceUnavailable())
                .andExpect(header().exists("Retry-After"));
    }

    private MockHttpServletRequestBuilder search(String region, String... ids) {
        var request = get("/api/deals/search").param("title", " Game ").param("region", region);
        return ids.length == 0 ? request : request.param("storeIds", ids);
    }

    private SearchPreview offer(String slug, String region, String price) {
        var amount = new BigDecimal(price);
        return new SearchPreview(new ListingKey(slug, "42", region), "Game", "https://example.test/" + slug + "/42",
                null, RegionalStores.markets(slug).get(region), amount, amount, BigDecimal.ZERO);
    }

    private List<Long> counts() {
        return jdbc.sql("""
                SELECT count(*) FROM games UNION ALL SELECT count(*) FROM listings
                UNION ALL SELECT count(*) FROM price_history UNION ALL SELECT count(*) FROM wishlist_items
                """).query(Long.class).list();
    }
}
