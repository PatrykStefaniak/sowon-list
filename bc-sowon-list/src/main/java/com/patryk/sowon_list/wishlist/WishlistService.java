package com.patryk.sowon_list.wishlist;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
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
import com.patryk.sowon_list.cheapshark.CheapSharkClient.DealOffer;
import com.patryk.sowon_list.store.StoreCatalogService;
import com.patryk.sowon_list.wishlist.WishlistController.AddItem;
import com.patryk.sowon_list.wishlist.WishlistRepository.WishlistItem;

@Service
class WishlistService {
    private static final long LAST_SUPPORTED_RELEASE_SECOND = Instant.parse("9999-12-31T23:59:59Z").getEpochSecond();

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
        Map<String, ObservedOffer> byDealId = new HashMap<>();
        Map<ListingKey, ResolvedItem> resolved = new LinkedHashMap<>();
        for (int index = 0; index < items.size(); index++) {
            AddItem item = items.get(index);
            String decodedId = UriUtils.decode(item.dealId(), StandardCharsets.UTF_8);
            ObservedOffer observed;
            try {
                observed = byDealId.computeIfAbsent(decodedId, this::lookupDeal);
            } catch (ResponseStatusException failure) {
                failure.getBody().setProperty("itemIndex", index);
                throw failure;
            }
            DealOffer offer = observed.offer();
            if (!item.storeId().equals(CheapSharkClient.STORE_ID_PREFIX + offer.storeID())) {
                throw itemError(HttpStatus.BAD_REQUEST, "The deal does not belong to the selected store.", index);
            }

            var key = new ListingKey(item.storeId(), offer.gameID(), item.region());
            BigDecimal target = item.targetPrice() == null ? null : item.targetPrice().setScale(2);
            var resolvedItem = new ResolvedItem(key, offer, CheapSharkClient.redirectUrl(decodedId), target,
                    observed.checkedAt(), index);
            ResolvedItem previous = resolved.putIfAbsent(key, resolvedItem);
            if (previous != null && !Objects.equals(previous.targetPrice(), target)) {
                throw itemError(HttpStatus.CONFLICT, "The batch has different targets for the same listing.", index);
            }
        }
        return resolved;
    }

    private ObservedOffer lookupDeal(String decodedId) {
        DealOffer offer = cheapShark.lookupDeal(decodedId);
        return new ObservedOffer(offer, OffsetDateTime.now(ZoneOffset.UTC).truncatedTo(ChronoUnit.MICROS));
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
            long storeId = wishlist.lockStore(key.storeId()).orElseThrow(() ->
                    itemError(HttpStatus.BAD_REQUEST, "The selected store is no longer enabled.", item.index()));
            long gameId = wishlist.saveGame(storeId, item);
            var listing = wishlist.saveListing(gameId, item);
            var saved = wishlist.addItem(account.id(), listing.id(), item.targetPrice());
            if (!Objects.equals(saved.targetPrice(), item.targetPrice())) {
                throw itemError(HttpStatus.CONFLICT, "The listing is already saved with a different target.", item.index());
            }
            results.put(key, new SavedItem(saved.added() ? "added" : "alreadyPresent", key.storeId(),
                    key.productId(), item.offer().name(), key.region(), listing.currency(), listing.url(),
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

    private record ObservedOffer(DealOffer offer, OffsetDateTime checkedAt) {}

    record ListingKey(String storeId, String productId, String region) {}

    record ResolvedItem(ListingKey key, DealOffer offer, String url, BigDecimal targetPrice, OffsetDateTime checkedAt,
            int index) {
        LocalDate releaseDate() {
            Long seconds = offer.releaseDate();
            return seconds != null && seconds > 0 && seconds <= LAST_SUPPORTED_RELEASE_SECOND
                    ? Instant.ofEpochSecond(seconds).atOffset(ZoneOffset.UTC).toLocalDate()
                    : null;
        }
    }

    record SavedItem(String status, String storeId, String productId, String title, String region, String currency,
            String url, BigDecimal currentPrice, BigDecimal targetPrice, OffsetDateTime addedAt) {}
}
