package com.patryk.sowon_list.store;

import java.util.List;
import java.util.Locale;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import com.patryk.sowon_list.cheapshark.CheapSharkCatalog;
import com.patryk.sowon_list.cheapshark.CheapSharkCatalog.StoreEntry;
import com.patryk.sowon_list.store.StoreCatalogService.RegionalStore;

@RestController
public class StoreController {
    private final StoreCatalogService catalog;

    StoreController(StoreCatalogService catalog) {
        this.catalog = catalog;
    }

    @GetMapping("/api/stores")
    public ResponseEntity<StoreResponse> listStores() {
        List<RegionalStore> regionalStores = catalog.regionalStores();
        CheapSharkCatalog.Snapshot usCatalog = catalog.cheapSharkStores();
        return ResponseEntity.ok()
                .header("CheapShark-Catalog-Status", usCatalog.status().name().toLowerCase(Locale.ROOT))
                .body(new StoreResponse(regionalStores, usCatalog.stores()));
    }

    public record StoreResponse(List<RegionalStore> regionalStores, List<StoreEntry> usOnlyStores) {
    }
}
