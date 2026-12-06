package com.patryk.sowon_list.store;

import java.util.List;

import org.springframework.stereotype.Service;

@Service
public class StoreCatalogService {
    private final StoreRepository stores;

    StoreCatalogService(StoreRepository stores) {
        this.stores = stores;
    }

    public List<RegionalStore> regionalStores() {
        return stores.findAllByOrderByNameAscSlugAsc().stream()
                .map(store -> new RegionalStore(store.getSlug(), store.getName(), store.getBaseUrl(), false))
                .toList();
    }

    public record RegionalStore(String id, String name, String baseUrl, boolean searchAvailable) {
    }
}
