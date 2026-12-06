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
    private final CheapSharkCatalog cheapShark;

    StoreController(StoreCatalogService catalog, CheapSharkCatalog cheapShark) {
        this.catalog = catalog;
        this.cheapShark = cheapShark;
    }

    @GetMapping("/api/stores")
    public ResponseEntity<StoreResponse> listStores() {
        List<RegionalStore> regionalStores = catalog.regionalStores();
        CheapSharkCatalog.Snapshot usCatalog = cheapShark.snapshot();
        return ResponseEntity.ok()
                .header("CheapShark-Catalog-Status", usCatalog.status().name().toLowerCase(Locale.ROOT))
                .body(new StoreResponse(regionalStores, usCatalog.stores()));
    }

    public record StoreResponse(List<RegionalStore> regionalStores, List<StoreEntry> usOnlyStores) {
    }
}
