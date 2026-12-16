package com.patryk.sowon_list.store;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import com.patryk.sowon_list.cheapshark.CheapSharkCatalog;
import com.patryk.sowon_list.cheapshark.CheapSharkCatalog.Snapshot;
import com.patryk.sowon_list.cheapshark.CheapSharkCatalog.Status;
import com.patryk.sowon_list.cheapshark.CheapSharkCatalog.StoreEntry;
import com.patryk.sowon_list.cheapshark.CheapSharkClient;
import com.patryk.sowon_list.pricing.RegionalStores;

@Service
public class StoreCatalogService {
    private final StoreRepository stores;
    private final CheapSharkCatalog cheapShark;
    private final RegionalStores regional;

    StoreCatalogService(StoreRepository stores, CheapSharkCatalog cheapShark, RegionalStores regional) {
        this.stores = stores;
        this.cheapShark = cheapShark;
        this.regional = regional;
    }

    public List<RegionalStore> regionalStores() {
        return stores.findAllBySourceAndEnabledTrueOrderByNameAscSlugAsc("regional").stream()
                .map(store -> {
                    var markets = regional.activeMarkets(store.getSlug());
                    return new RegionalStore(store.getSlug(), store.getName(), store.getBaseUrl(),
                            !markets.isEmpty(), markets);
                })
                .toList();
    }

    public Snapshot cheapSharkStores() {
        return filterCheapSharkSnapshot(enabledCheapSharkSlugs());
    }

    public List<String> resolveCheapSharkProviderIds(List<String> selectedSlugs) {
        Set<String> allowed = enabledCheapSharkSlugs();
        for (String slug : selectedSlugs) {
            if (!allowed.contains(slug)) {
                throw new InvalidStore(slug);
            }
        }
        if (allowed.isEmpty()) {
            return List.of();
        }

        Snapshot snapshot = filterCheapSharkSnapshot(allowed);
        if (snapshot.status() == Status.UNAVAILABLE) {
            throw snapshot.refreshFailure();
        }
        List<String> active = snapshot.stores().stream().map(StoreEntry::id).toList();
        List<String> requested = selectedSlugs.isEmpty() ? active : selectedSlugs;
        List<String> providerIds = new ArrayList<>();
        for (String slug : requested) {
            if (!active.contains(slug)) {
                if (snapshot.status() == Status.STALE) {
                    throw snapshot.refreshFailure();
                }
                throw new InvalidStore(slug);
            }
            providerIds.add(slug.substring(CheapSharkClient.STORE_ID_PREFIX.length()));
        }
        return providerIds;
    }

    public Set<String> enabledCheapSharkSlugs() {
        return stores.findAllBySourceAndEnabledTrueOrderByNameAscSlugAsc("cheapshark").stream()
                .map(Store::getSlug).collect(Collectors.toSet());
    }

    private Snapshot filterCheapSharkSnapshot(Set<String> allowed) {
        Snapshot upstream = cheapShark.snapshot();
        List<StoreEntry> available = upstream.stores().stream()
                .filter(store -> allowed.contains(store.id()))
                .toList();
        return new Snapshot(available, upstream.status(), upstream.refreshFailure());
    }

    public static final class InvalidStore extends ResponseStatusException {
        private final String slug;

        private InvalidStore(String slug) {
            super(HttpStatus.BAD_REQUEST, "Unknown or inactive CheapShark store: " + slug);
            this.slug = slug;
        }

        public String slug() {
            return slug;
        }
    }

    public record RegionalStore(String id, String name, String baseUrl, boolean searchAvailable,
            Map<String, String> markets) {
    }
}
