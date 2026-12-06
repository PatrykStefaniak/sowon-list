package com.patryk.sowon_list.deal;

import static org.springframework.http.HttpStatus.BAD_REQUEST;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import com.patryk.sowon_list.cheapshark.CheapSharkCatalog;
import com.patryk.sowon_list.cheapshark.CheapSharkClient;
import com.patryk.sowon_list.cheapshark.CheapSharkClient.Deal;
import com.patryk.sowon_list.store.StoreCatalogService;
import com.patryk.sowon_list.store.StoreCatalogService.RegionalStore;

@Service
class DealSearchService {
    private static final BigDecimal MAX_PRICE = BigDecimal.valueOf(1000);
    private static final BigDecimal HALF = new BigDecimal("0.5");

    private final StoreCatalogService storeCatalog;
    private final CheapSharkCatalog cheapSharkCatalog;
    private final CheapSharkClient cheapShark;

    DealSearchService(StoreCatalogService storeCatalog, CheapSharkCatalog cheapSharkCatalog,
            CheapSharkClient cheapShark) {
        this.storeCatalog = storeCatalog;
        this.cheapSharkCatalog = cheapSharkCatalog;
        this.cheapShark = cheapShark;
    }

    SearchResponse search(String title, String region, List<String> storeIds, BigDecimal maxPrice) {
        String query = title.strip();
        if (query.isEmpty() || query.length() > 100) {
            throw new ResponseStatusException(BAD_REQUEST, "Title must have between 1 and 100 characters.");
        }
        if (!region.matches("[A-Z]{2}")) {
            throw new ResponseStatusException(BAD_REQUEST, "Region must be an uppercase two-letter country code.");
        }
        if (maxPrice != null && (maxPrice.signum() < 0 || maxPrice.compareTo(MAX_PRICE) > 0)) {
            throw new ResponseStatusException(BAD_REQUEST, "Max price must be between 0 and 1000.");
        }
        if (storeIds.size() > 50 || storeIds.stream().anyMatch(String::isBlank)) {
            throw new ResponseStatusException(BAD_REQUEST, "Provide at most 50 non-blank store IDs.");
        }

        boolean usSearch = CheapSharkClient.REGION.equals(region);
        if (storeIds.isEmpty()) {
            if (usSearch) {
                return searchCheapShark(query, List.of(), maxPrice, List.of());
            }
            return new SearchResponse(List.of(), storeCatalog.regionalStores().stream()
                    .map(store -> unsearched(store.id()))
                    .toList());
        }

        List<String> regionalIds = new ArrayList<>();
        List<String> cheapSharkIds = new ArrayList<>();
        for (String id : storeIds.stream().distinct().toList()) {
            if (id.startsWith(CheapSharkClient.STORE_ID_PREFIX)) {
                if (!usSearch) {
                    throw new ResponseStatusException(BAD_REQUEST, "CheapShark stores are only searchable in US.");
                }
                if (!id.substring(CheapSharkClient.STORE_ID_PREFIX.length()).matches("[0-9]+")) {
                    throw new ResponseStatusException(BAD_REQUEST, "Invalid CheapShark store ID.");
                }
                cheapSharkIds.add(id);
            } else {
                regionalIds.add(id);
            }
        }

        List<UnsearchedStore> unsearchedStores = unsearchedRegionalStores(regionalIds);
        if (cheapSharkIds.isEmpty()) {
            return new SearchResponse(List.of(), unsearchedStores);
        }
        List<String> providerIds = cheapSharkCatalog.resolveProviderIds(cheapSharkIds);
        return searchCheapShark(query, providerIds, maxPrice, unsearchedStores);
    }

    private List<UnsearchedStore> unsearchedRegionalStores(List<String> regionalIds) {
        if (regionalIds.isEmpty()) {
            return List.of();
        }
        Set<String> knownIds = storeCatalog.regionalStores().stream().map(RegionalStore::id)
                .collect(Collectors.toSet());
        if (!knownIds.containsAll(regionalIds)) {
            throw new ResponseStatusException(BAD_REQUEST, "Unknown regional store.");
        }
        return regionalIds.stream().map(DealSearchService::unsearched).toList();
    }

    private SearchResponse searchCheapShark(String title, List<String> providerIds, BigDecimal maxPrice,
            List<UnsearchedStore> unsearchedStores) {
        List<DealResponse> deals = cheapShark.searchDeals(title, providerIds, maxPrice).stream()
                .map(DealSearchService::toResponse)
                .toList();
        return new SearchResponse(deals, unsearchedStores);
    }

    private static DealResponse toResponse(Deal deal) {
        BigDecimal roundedSavings = deal.savings().add(HALF).setScale(0, RoundingMode.FLOOR);
        return new DealResponse(deal.dealID(), deal.gameID(), deal.title(), deal.storeID(),
                CheapSharkClient.STORE_ID_PREFIX + deal.storeID(), deal.salePrice(), deal.normalPrice(),
                roundedSavings, deal.thumb() == null ? "" : deal.thumb(), deal.steamRatingText(),
                CheapSharkClient.REGION, CheapSharkClient.CURRENCY);
    }

    private static UnsearchedStore unsearched(String id) {
        return new UnsearchedStore(id, "search_not_implemented");
    }

    public record SearchResponse(List<DealResponse> deals, List<UnsearchedStore> unsearchedStores) {
    }

    public record UnsearchedStore(String storeId, String reason) {
    }

    public record DealResponse(String dealID, String gameID, String title, String storeID, String storeId,
            BigDecimal salePrice, BigDecimal normalPrice, BigDecimal savings, String thumb, String rating,
            String region, String currency) {
    }
}
