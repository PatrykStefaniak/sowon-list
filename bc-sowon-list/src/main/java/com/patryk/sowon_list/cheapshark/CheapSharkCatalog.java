package com.patryk.sowon_list.cheapshark;

import static org.springframework.http.HttpStatus.BAD_REQUEST;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import com.patryk.sowon_list.cheapshark.CheapSharkClient.UnavailableException;

@Service
public class CheapSharkCatalog {
    private static final Duration FRESH_FOR = Duration.ofMinutes(15);
    private static final Duration KEEP_FOR = Duration.ofHours(24);
    private static final Duration RETRY_DELAY = Duration.ofSeconds(30);

    private final CheapSharkClient client;
    private final Clock clock;
    private List<StoreEntry> stores = List.of();
    private Instant fetchedAt = Instant.MIN;
    private Instant nextRefresh = Instant.MIN;
    private UnavailableException refreshFailure;

    @Autowired
    CheapSharkCatalog(CheapSharkClient client) {
        this(client, Clock.systemUTC());
    }

    CheapSharkCatalog(CheapSharkClient client, Clock clock) {
        this.client = client;
        this.clock = clock;
    }

    public synchronized Snapshot snapshot() {
        Instant now = clock.instant();
        if (!now.isBefore(nextRefresh)) {
            refresh();
            now = clock.instant();
        }
        if (refreshFailure == null) {
            return new Snapshot(stores, Status.FRESH, null);
        }
        if (now.isBefore(fetchedAt.plus(KEEP_FOR))) {
            return new Snapshot(stores, Status.STALE, refreshFailure);
        }
        return new Snapshot(List.of(), Status.UNAVAILABLE, refreshFailure);
    }

    private void refresh() {
        try {
            stores = client.fetchActiveStores().stream()
                    .map(store -> new StoreEntry(CheapSharkClient.STORE_ID_PREFIX + store.storeID(), store.storeName(),
                            CheapSharkClient.REGION))
                    .sorted(Comparator.comparing(StoreEntry::name, String.CASE_INSENSITIVE_ORDER)
                            .thenComparing(StoreEntry::id))
                    .toList();
            fetchedAt = clock.instant();
            nextRefresh = fetchedAt.plus(FRESH_FOR);
            refreshFailure = null;
        } catch (UnavailableException failure) {
            refreshFailure = failure;
            nextRefresh = clock.instant().plus(RETRY_DELAY);
        }
    }

    public List<String> resolveProviderIds(List<String> selectedIds) {
        Snapshot catalog = snapshot();
        for (String id : selectedIds) {
            if (catalog.stores().stream().noneMatch(store -> store.id().equals(id))) {
                if (catalog.status() != Status.FRESH) {
                    // A stale or missing list cannot rule out newly added stores.
                    throw catalog.refreshFailure();
                }
                throw new ResponseStatusException(BAD_REQUEST, "Unknown or inactive CheapShark store.");
            }
        }
        return selectedIds.stream().map(id -> id.substring(CheapSharkClient.STORE_ID_PREFIX.length())).toList();
    }

    public record StoreEntry(String id, String name, String region) {
    }

    public enum Status {
        FRESH, STALE, UNAVAILABLE
    }

    public record Snapshot(List<StoreEntry> stores, Status status, UnavailableException refreshFailure) {
    }
}
