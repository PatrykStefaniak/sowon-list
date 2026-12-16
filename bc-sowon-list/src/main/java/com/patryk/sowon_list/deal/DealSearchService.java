package com.patryk.sowon_list.deal;

import static org.springframework.http.HttpStatus.BAD_REQUEST;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

import jakarta.annotation.PreDestroy;

import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.UriUtils;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.patryk.sowon_list.cheapshark.CheapSharkClient;
import com.patryk.sowon_list.cheapshark.CheapSharkClient.Deal;
import com.patryk.sowon_list.pricing.RegionalStoreAdapter;
import com.patryk.sowon_list.pricing.RegionalStoreAdapter.SearchPreview;
import com.patryk.sowon_list.pricing.RegionalStores;
import com.patryk.sowon_list.pricing.StorefrontHttp;
import com.patryk.sowon_list.pricing.StorefrontHttp.Unavailable;
import com.patryk.sowon_list.store.StoreCatalogService;
import com.patryk.sowon_list.store.StoreCatalogService.RegionalStore;

@Service
class DealSearchService {
    private static final Comparator<DealResponse> ORDER = Comparator.comparing(DealResponse::currency)
            .thenComparing(DealResponse::salePrice).thenComparing(DealResponse::storeId)
            .thenComparing(DealResponse::productId).thenComparing(DealResponse::url);

    private final StoreCatalogService catalog;
    private final CheapSharkClient cheapShark;
    private final RegionalStores regional;
    // No unbounded queue of stale queries. A saturated pool is a temporary source failure.
    private final ThreadPoolExecutor workers = new ThreadPoolExecutor(0, 8, 30, TimeUnit.SECONDS,
            new SynchronousQueue<>(), Thread.ofPlatform().daemon().name("store-search-", 0).factory());

    DealSearchService(StoreCatalogService catalog, CheapSharkClient cheapShark, RegionalStores regional) {
        this.catalog = catalog;
        this.cheapShark = cheapShark;
        this.regional = regional;
    }

    @PreDestroy
    void shutdown() {
        workers.shutdown();
    }

    SearchResponse search(String title, String region, List<String> storeIds, BigDecimal maxPrice) {
        String query = title.strip();
        validate(query, region, storeIds, maxPrice);
        boolean all = storeIds.isEmpty();
        boolean us = CheapSharkClient.REGION.equals(region);
        List<String> selected = storeIds.stream().distinct().toList();
        List<String> sellers = selected.stream().filter(id -> id.startsWith(CheapSharkClient.STORE_ID_PREFIX)).toList();
        if (!sellers.isEmpty() && !us) {
            throw new ResponseStatusException(BAD_REQUEST, "CheapShark stores are only searchable in US.");
        }

        // Resolve database eligibility and validate the entire selection before dispatching deal requests.
        List<UnsearchedStore> skipped = new ArrayList<>();
        List<String> direct = selected.stream().filter(id -> !sellers.contains(id)).toList();
        List<RegionalStoreAdapter> adapters = selectRegional(direct, region, all, skipped);
        List<CompletableFuture<Result>> pending = new ArrayList<>();
        if (us && (all || !sellers.isEmpty())) {
            addCheapShark(pending, sellers, query, maxPrice);
        }
        for (var adapter : adapters) {
            String id = adapter.storeId();
            pending.add(dispatch(List.of(id), () -> adapter.search(query, region).stream()
                    .map(offer -> toResponse(offer, id, region)).toList()));
        }
        return collect(pending, skipped, maxPrice);
    }

    private List<RegionalStoreAdapter> selectRegional(List<String> selected, String region, boolean all,
            List<UnsearchedStore> skipped) {
        if (!all && selected.isEmpty()) {
            return List.of();
        }
        List<RegionalStore> stores = catalog.regionalStores().stream()
                .filter(store -> all || selected.contains(store.id())).toList();
        if (!all && stores.size() != selected.size()) {
            throw new ResponseStatusException(BAD_REQUEST, "Unknown regional store.");
        }
        List<RegionalStoreAdapter> adapters = new ArrayList<>();
        for (RegionalStore store : stores) {
            if (!store.searchAvailable()) {
                // Preserve the default US search: only configured sources are implicitly selected.
                if (!all || !CheapSharkClient.REGION.equals(region)) {
                    String reason = RegionalStores.markets(store.id()).isEmpty()
                            ? "search_not_implemented" : "search_disabled";
                    skipped.add(new UnsearchedStore(store.id(), reason));
                }
            } else if (!store.markets().containsKey(region)) {
                if (!all) {
                    throw new ResponseStatusException(BAD_REQUEST, "Unsupported market for " + store.id());
                }
                skipped.add(new UnsearchedStore(store.id(), "unsupported_region"));
            } else {
                adapters.add(regional.adapter(store.id(), region).orElseThrow());
            }
        }
        return adapters;
    }

    private static void validate(String query, String region, List<String> storeIds, BigDecimal maxPrice) {
        if (query.isEmpty() || query.length() > 100) {
            throw new ResponseStatusException(BAD_REQUEST, "Title must have between 1 and 100 characters.");
        }
        if (!region.matches("[A-Z]{2}")) {
            throw new ResponseStatusException(BAD_REQUEST, "Region must be an uppercase two-letter country code.");
        }
        BigDecimal limit = "US".equals(region) ? BigDecimal.valueOf(1000) : new BigDecimal("99999999.99");
        if (maxPrice != null && (maxPrice.signum() < 0 || maxPrice.compareTo(limit) > 0)) {
            throw new ResponseStatusException(BAD_REQUEST, "Max price must be between 0 and " + limit + ".");
        }
        if (storeIds.size() > 50 || storeIds.stream().anyMatch(String::isBlank)) {
            throw new ResponseStatusException(BAD_REQUEST, "Provide at most 50 non-blank store IDs.");
        }
    }

    private void addCheapShark(List<CompletableFuture<Result>> pending, List<String> sellers, String query,
            BigDecimal maxPrice) {
        try {
            List<String> ids = catalog.resolveCheapSharkProviderIds(sellers);
            if (!ids.isEmpty()) {
                var slugs = ids.stream().map(id -> CheapSharkClient.STORE_ID_PREFIX + id).toList();
                pending.add(dispatch(slugs, () -> cheapShark.searchDeals(query, ids, maxPrice).stream()
                        .map(DealSearchService::toResponse).toList()));
            }
        } catch (Unavailable failure) {
            // When the catalog itself failed, we only know the locally enabled sellers.
            var affected = sellers.isEmpty() ? catalog.enabledCheapSharkSlugs().stream().sorted().toList() : sellers;
            pending.add(CompletableFuture.completedFuture(new Result(affected, List.of(), failure)));
        }
    }

    private static SearchResponse collect(List<CompletableFuture<Result>> pending, List<UnsearchedStore> skipped,
            BigDecimal maxPrice) {
        List<DealResponse> deals = new ArrayList<>();
        List<Unavailable> failures = new ArrayList<>();
        for (var future : pending) {
            Result result = future.join();
            if (result.failure() == null) {
                deals.addAll(result.deals());
            } else {
                failures.add(result.failure());
                String reason = switch (result.failure().status()) {
                    case SERVICE_UNAVAILABLE -> "temporarily_unavailable";
                    case GATEWAY_TIMEOUT -> "timeout";
                    default -> "upstream_error";
                };
                result.ids().forEach(id -> skipped.add(new UnsearchedStore(id, reason)));
            }
        }
        if (!failures.isEmpty() && failures.size() == pending.size()) {
            // Honor the longest cooldown, then prefer timeout over bad gateway.
            throw failures.stream().max(Comparator.comparing(Unavailable::retryAt,
                    Comparator.nullsFirst(Comparator.naturalOrder())).thenComparingInt(f -> f.status().value()))
                    .orElseThrow();
        }
        deals.removeIf(deal -> maxPrice != null && deal.salePrice().compareTo(maxPrice) > 0);
        deals.sort(ORDER);
        skipped.sort(Comparator.comparing(UnsearchedStore::storeId));
        return new SearchResponse(deals, skipped);
    }

    private CompletableFuture<Result> dispatch(List<String> ids, Supplier<List<DealResponse>> search) {
        try {
            return CompletableFuture.supplyAsync(() -> {
                try {
                    return new Result(ids, search.get(), null);
                } catch (Unavailable failure) {
                    return new Result(ids, List.of(), failure);
                }
            }, workers);
        } catch (RejectedExecutionException full) {
            return CompletableFuture.completedFuture(new Result(ids, List.of(), StorefrontHttp.busy()));
        }
    }

    private static DealResponse toResponse(SearchPreview offer, String storeId, String region) {
        var key = offer.key();
        if (!storeId.equals(key.storeId()) || !region.equals(key.region())) {
            throw StorefrontHttp.badResponse();
        }
        return new DealResponse(key.storeId(), key.productId(), offer.url(), offer.title(), offer.currentPrice(),
                offer.regularPrice(), offer.discountPercent(), offer.coverUrl(), null, key.region(), offer.currency(),
                null, null, null);
    }

    private static DealResponse toResponse(Deal deal) {
        String url;
        try {
            url = CheapSharkClient.redirectUrl(UriUtils.decode(deal.dealID(), StandardCharsets.UTF_8));
        } catch (IllegalArgumentException invalidId) {
            throw StorefrontHttp.badResponse();
        }
        BigDecimal rounded = deal.savings().add(new BigDecimal("0.5")).setScale(0, RoundingMode.FLOOR);
        return new DealResponse(CheapSharkClient.STORE_ID_PREFIX + deal.storeID(), deal.gameID(), url, deal.title(),
                deal.salePrice(), deal.normalPrice(), rounded, deal.thumb() == null ? "" : deal.thumb(),
                deal.steamRatingText(), CheapSharkClient.REGION, CheapSharkClient.CURRENCY,
                deal.dealID(), deal.gameID(), deal.storeID());
    }

    private record Result(List<String> ids, List<DealResponse> deals, Unavailable failure) {}

    public record SearchResponse(List<DealResponse> deals, List<UnsearchedStore> unsearchedStores) {}
    public record UnsearchedStore(String storeId, String reason) {}

    public record DealResponse(String storeId, String productId, String url, String title, BigDecimal salePrice,
            BigDecimal normalPrice, BigDecimal savings, String thumb, String rating, String region, String currency,
            @JsonInclude(JsonInclude.Include.NON_NULL) String dealID,
            @JsonInclude(JsonInclude.Include.NON_NULL) String gameID,
            @JsonInclude(JsonInclude.Include.NON_NULL) String storeID) {}
}
