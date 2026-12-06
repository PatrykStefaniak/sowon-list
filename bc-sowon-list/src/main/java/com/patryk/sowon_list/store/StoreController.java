package com.patryk.sowon_list.store;

import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class StoreController {
    private final StoreRepository stores;

    StoreController(StoreRepository stores) {
        this.stores = stores;
    }

    @GetMapping("/api/stores")
    public List<StoreResponse> listStores() {
        return stores.findAllByOrderByNameAscSlugAsc().stream()
                .map(store -> new StoreResponse(store.getSlug(), store.getName(), store.getBaseUrl()))
                .toList();
    }

    public record StoreResponse(String id, String name, String baseUrl) {
    }
}
