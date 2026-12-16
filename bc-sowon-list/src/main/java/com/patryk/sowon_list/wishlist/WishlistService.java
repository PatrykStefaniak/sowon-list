package com.patryk.sowon_list.wishlist;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.ErrorResponseException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.UriUtils;

import com.patryk.sowon_list.auth.PasswordAccounts.AccountPrincipal;
import com.patryk.sowon_list.cheapshark.CheapSharkClient;
import com.patryk.sowon_list.pricing.ConfirmedOffer;
import com.patryk.sowon_list.pricing.ListingKey;
import com.patryk.sowon_list.pricing.RegionalStoreAdapter;
import com.patryk.sowon_list.pricing.RegionalStores;
import com.patryk.sowon_list.pricing.StorefrontHttp;
import com.patryk.sowon_list.store.StoreCatalogService;
import com.patryk.sowon_list.wishlist.WishlistController.AddItem;
import com.patryk.sowon_list.wishlist.WishlistRepository.SavedListing;
import com.patryk.sowon_list.wishlist.WishlistRepository.WishlistItem;

@Service
class WishlistService {
    private final StoreCatalogService stores;
    private final CheapSharkClient cheapShark;
    private final RegionalStores regional;
    private final WishlistRepository wishlist;
    private final TransactionTemplate transactions;

    WishlistService(StoreCatalogService stores, CheapSharkClient cheapShark, RegionalStores regional,
            WishlistRepository wishlist, PlatformTransactionManager transactions) {
        this.stores = stores;
        this.cheapShark = cheapShark;
        this.regional = regional;
        this.wishlist = wishlist;
        this.transactions = new TransactionTemplate(transactions);
    }

    List<SavedItem> add(AccountPrincipal account, List<AddItem> items) {
        var adapters = validateSelections(items);
        Map<ListingKey, ResolvedItem> resolved = resolveOffers(items, adapters);
        return Objects.requireNonNull(transactions.execute(status -> saveBatch(account, resolved)));
    }

    WishlistItem updateTarget(AccountPrincipal account, ListingKey key, BigDecimal targetPrice) {
        return Objects.requireNonNull(transactions.execute(status -> {
            requireCurrentAccount(account);
            return wishlist.updateTarget(account.id(), key, targetPrice).orElseThrow(() ->
                    new ResponseStatusException(HttpStatus.NOT_FOUND, "This listing is not saved in your wishlist."));
        }));
    }

    void delete(AccountPrincipal account, ListingKey key) {
        transactions.executeWithoutResult(status -> {
            requireCurrentAccount(account);
            wishlist.deleteItem(account.id(), key);
        });
    }

    private Map<ListingKey, RegionalStoreAdapter> validateSelections(List<AddItem> items) {
        Map<String, Integer> sellers = new LinkedHashMap<>();
        Map<ListingKey, RegionalStoreAdapter> adapters = new HashMap<>();
        List<String> enabled = items.stream().anyMatch(item -> item.productId() != null)
                ? stores.regionalStores().stream().map(StoreCatalogService.RegionalStore::id).toList()
                : List.of();
        for (int i = 0; i < items.size(); i++) {
            AddItem item = items.get(i);
            if (item.storeId().startsWith(CheapSharkClient.STORE_ID_PREFIX)) {
                if (item.dealId() == null || item.productId() != null || !CheapSharkClient.REGION.equals(item.region())) {
                    throw itemError(HttpStatus.BAD_REQUEST, "CheapShark requires a US deal ID only.", i);
                }
                sellers.putIfAbsent(item.storeId(), i);
            } else {
                if (item.productId() == null || item.dealId() != null) {
                    throw itemError(HttpStatus.BAD_REQUEST, "A direct store requires a product ID only.", i);
                }
                if (!enabled.contains(item.storeId())) {
                    throw itemError(HttpStatus.BAD_REQUEST, "Unknown or disabled regional store.", i);
                }
                int index = i;
                var adapter = regional.adapter(item.storeId(), item.region()).orElseThrow(() ->
                        itemError(HttpStatus.BAD_REQUEST, "Unsupported store or market.", index));
                try {
                    adapter.requireProductId(item.productId());
                } catch (IllegalArgumentException invalid) {
                    throw itemError(HttpStatus.BAD_REQUEST, "Invalid retailer product ID.", i);
                }
                adapters.put(new ListingKey(item.storeId(), item.productId(), item.region()), adapter);
            }
        }
        if (!sellers.isEmpty()) {
            try {
                stores.resolveCheapSharkProviderIds(List.copyOf(sellers.keySet()));
            } catch (StoreCatalogService.InvalidStore invalid) {
                throw itemError(HttpStatus.BAD_REQUEST, invalid.getReason(), sellers.get(invalid.slug()));
            } catch (StorefrontHttp.Unavailable failure) {
                throw upstreamError(failure, sellers.values().iterator().next());
            }
        }
        return adapters;
    }

    private Map<ListingKey, ResolvedItem> resolveOffers(List<AddItem> items,
            Map<ListingKey, RegionalStoreAdapter> adapters) {
        Map<String, ConfirmedOffer> byDealId = new HashMap<>();
        Map<ListingKey, ResolvedItem> resolved = new LinkedHashMap<>();
        for (int index = 0; index < items.size(); index++) {
            AddItem item = items.get(index);
            ConfirmedOffer offer;
            try {
                if (item.productId() != null) {
                    var key = new ListingKey(item.storeId(), item.productId(), item.region());
                    ResolvedItem existing = resolved.get(key);
                    offer = existing == null ? confirm(adapters.get(key), key) : existing.offer();
                } else {
                    String decodedId = UriUtils.decode(item.dealId(), StandardCharsets.UTF_8);
                    offer = byDealId.computeIfAbsent(decodedId, this::lookupDeal);
                }
            } catch (StorefrontHttp.Unavailable failure) {
                throw upstreamError(failure, index);
            } catch (ResponseStatusException failure) {
                failure.getBody().setProperty("itemIndex", index);
                throw failure;
            }
            ListingKey key = offer.observation().key();
            if (!item.storeId().equals(key.storeId()) || !item.region().equals(key.region())) {
                throw itemError(HttpStatus.BAD_REQUEST, "The deal does not belong to the selected store.", index);
            }

            BigDecimal target = item.targetPrice() == null ? null : item.targetPrice().setScale(2);
            String source = item.productId() == null ? "cheapshark" : "regional";
            var resolvedItem = new ResolvedItem(offer, source, target, index);
            ResolvedItem previous = resolved.putIfAbsent(key, resolvedItem);
            if (previous != null && !Objects.equals(previous.targetPrice(), target)) {
                throw itemError(HttpStatus.CONFLICT, "The batch has different targets for the same listing.", index);
            }
        }
        return resolved;
    }

    private static ConfirmedOffer confirm(RegionalStoreAdapter adapter, ListingKey key) {
        var offer = adapter.confirm(key.productId(), key.region()).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "No confirmed offer in the selected market."));
        if (!key.equals(offer.observation().key())) {
            throw StorefrontHttp.badResponse();
        }
        return offer;
    }

    private ConfirmedOffer lookupDeal(String decodedId) {
        return cheapShark.lookupDeal(decodedId).confirmed(decodedId, OffsetDateTime.now(ZoneOffset.UTC));
    }

    private List<SavedItem> saveBatch(AccountPrincipal account, Map<ListingKey, ResolvedItem> resolved) {
        requireCurrentAccount(account);
        // Take locks in the same order even when concurrent batches order their items differently.
        List<ListingKey> lockOrder = resolved.keySet().stream()
                .sorted(Comparator.comparing(ListingKey::storeId).thenComparing(ListingKey::productId)
                        .thenComparing(ListingKey::region))
                .toList();
        Map<ListingKey, SavedItem> results = new HashMap<>();
        for (ListingKey key : lockOrder) {
            ResolvedItem item = resolved.get(key);
            long storeId = wishlist.lockStore(key.storeId(), item.source()).orElseThrow(() ->
                    itemError(HttpStatus.BAD_REQUEST, "The selected store is no longer enabled.", item.index()));
            long gameId = wishlist.saveGame(storeId, item.offer());
            SavedListing listing;
            try {
                listing = wishlist.saveListing(gameId, item.offer().observation(), item.offer().url());
            } catch (WishlistRepository.CurrencyMismatch mismatch) {
                throw itemError(HttpStatus.CONFLICT, "The saved listing uses a different currency.", item.index());
            }
            var saved = wishlist.addItem(account.id(), listing.id(), item.targetPrice());
            if (!Objects.equals(saved.targetPrice(), item.targetPrice())) {
                throw itemError(HttpStatus.CONFLICT, "The listing is already saved with a different target.", item.index());
            }
            results.put(key, new SavedItem(saved.added() ? "added" : "alreadyPresent", key.storeId(),
                    key.productId(), item.offer().title(), key.region(), listing.currency(), listing.url(),
                    listing.price(), saved.targetPrice(), saved.addedAt()));
        }
        return resolved.keySet().stream().map(results::get).toList();
    }

    private void requireCurrentAccount(AccountPrincipal account) {
        if (!wishlist.lockAccount(account)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
    }

    private static ResponseStatusException itemError(HttpStatus status, String reason, int index) {
        var exception = new ResponseStatusException(status, reason);
        exception.getBody().setProperty("itemIndex", index);
        return exception;
    }

    private static ErrorResponseException upstreamError(StorefrontHttp.Unavailable failure, int index) {
        var body = ProblemDetail.forStatusAndDetail(failure.status(), failure.getMessage());
        body.setProperty("itemIndex", index);
        var error = new ErrorResponseException(failure.status(), body, failure);
        Long delay = failure.retryAfterSeconds(Instant.now());
        if (delay != null) {
            error.getHeaders().set(HttpHeaders.RETRY_AFTER, delay.toString());
        }
        return error;
    }

    private record ResolvedItem(ConfirmedOffer offer, String source, BigDecimal targetPrice, int index) {}

    record SavedItem(String status, String storeId, String productId, String title, String region, String currency,
            String url, BigDecimal currentPrice, BigDecimal targetPrice, OffsetDateTime addedAt) {}
}
