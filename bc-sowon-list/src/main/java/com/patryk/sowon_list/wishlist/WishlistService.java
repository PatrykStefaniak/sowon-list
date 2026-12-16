package com.patryk.sowon_list.wishlist;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.UriUtils;

import com.patryk.sowon_list.auth.PasswordAccounts.AccountPrincipal;
import com.patryk.sowon_list.cheapshark.CheapSharkClient;
import com.patryk.sowon_list.pricing.ConfirmedOffer;
import com.patryk.sowon_list.pricing.ListingKey;
import com.patryk.sowon_list.store.StoreCatalogService;
import com.patryk.sowon_list.wishlist.WishlistController.AddItem;
import com.patryk.sowon_list.wishlist.WishlistRepository.WishlistItem;

@Service
class WishlistService {
    private final StoreCatalogService stores;
    private final CheapSharkClient cheapShark;
    private final WishlistRepository wishlist;
    private final TransactionTemplate transactions;

    WishlistService(StoreCatalogService stores, CheapSharkClient cheapShark, WishlistRepository wishlist,
            PlatformTransactionManager transactions) {
        this.stores = stores;
        this.cheapShark = cheapShark;
        this.wishlist = wishlist;
        this.transactions = new TransactionTemplate(transactions);
    }

    List<SavedItem> add(AccountPrincipal account, List<AddItem> items) {
        stores.resolveCheapSharkProviderIds(items.stream().map(AddItem::storeId).distinct().toList());
        Map<ListingKey, ResolvedItem> resolved = resolveDeals(items);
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

    private Map<ListingKey, ResolvedItem> resolveDeals(List<AddItem> items) {
        Map<String, ConfirmedOffer> byDealId = new HashMap<>();
        Map<ListingKey, ResolvedItem> resolved = new LinkedHashMap<>();
        for (int index = 0; index < items.size(); index++) {
            AddItem item = items.get(index);
            String decodedId = UriUtils.decode(item.dealId(), StandardCharsets.UTF_8);
            ConfirmedOffer offer;
            try {
                offer = byDealId.computeIfAbsent(decodedId, this::lookupDeal);
            } catch (ResponseStatusException failure) {
                failure.getBody().setProperty("itemIndex", index);
                throw failure;
            }
            ListingKey key = offer.observation().key();
            if (!item.storeId().equals(key.storeId()) || !item.region().equals(key.region())) {
                throw itemError(HttpStatus.BAD_REQUEST, "The deal does not belong to the selected store.", index);
            }

            BigDecimal target = item.targetPrice() == null ? null : item.targetPrice().setScale(2);
            var resolvedItem = new ResolvedItem(offer, target, index);
            ResolvedItem previous = resolved.putIfAbsent(key, resolvedItem);
            if (previous != null && !Objects.equals(previous.targetPrice(), target)) {
                throw itemError(HttpStatus.CONFLICT, "The batch has different targets for the same listing.", index);
            }
        }
        return resolved;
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
            long storeId = wishlist.lockStore(key.storeId(), "cheapshark").orElseThrow(() ->
                    itemError(HttpStatus.BAD_REQUEST, "The selected store is no longer enabled.", item.index()));
            long gameId = wishlist.saveGame(storeId, item.offer());
            var listing = wishlist.saveListing(gameId, item.offer().observation(), item.offer().url());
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

    private record ResolvedItem(ConfirmedOffer offer, BigDecimal targetPrice, int index) {}

    record SavedItem(String status, String storeId, String productId, String title, String region, String currency,
            String url, BigDecimal currentPrice, BigDecimal targetPrice, OffsetDateTime addedAt) {}
}
