package com.patryk.sowon_list.wishlist;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import com.patryk.sowon_list.cheapshark.CheapSharkCatalog;
import com.patryk.sowon_list.cheapshark.CheapSharkClient;
import com.patryk.sowon_list.cheapshark.CheapSharkClient.Quote;
import com.patryk.sowon_list.pricing.ListingKey;
import com.patryk.sowon_list.pricing.StorefrontHttp;
import com.patryk.sowon_list.wishlist.ListingRefreshRepository.Claim;

@Component
class CheapSharkRefresh {
    private static final Logger log = LoggerFactory.getLogger(CheapSharkRefresh.class);
    private final ListingRefreshRepository listings;
    private final CheapSharkCatalog catalog;
    private final CheapSharkClient client;

    CheapSharkRefresh(ListingRefreshRepository listings, CheapSharkCatalog catalog, CheapSharkClient client) {
        this.listings = listings;
        this.catalog = catalog;
        this.client = client;
    }

    void poll(Clock clock) {
        if (!listings.hasDueCheapShark(OffsetDateTime.now(clock))) {
            return; // Even the seller catalog is unnecessary without due, watched listings.
        }
        var snapshot = catalog.snapshot();
        if (snapshot.status() != CheapSharkCatalog.Status.FRESH) {
            return;
        }
        var sellers = snapshot.stores().stream().map(CheapSharkCatalog.StoreEntry::id).collect(Collectors.toSet());
        var claims = listings.claimCheapShark(sellers, OffsetDateTime.now(clock));
        var watched = listings.stillWatched(claims, OffsetDateTime.now(clock));
        if (watched.isEmpty()) {
            return;
        }

        Map<ListingKey, Quote> quotes = Map.of();
        OffsetDateTime retryAfter = null;
        try {
            quotes = client.lookupGames(watched.stream().map(Claim::key).collect(Collectors.toSet()));
        } catch (StorefrontHttp.Unavailable failure) {
            log.warn("CheapShark price refresh failed: {}", failure.status());
            if (failure.retryAt() != null) {
                retryAfter = failure.retryAt().atOffset(ZoneOffset.UTC);
            }
        }
        for (Claim claim : watched) {
            Quote quote = quotes.get(claim.key());
            if (quote == null) {
                listings.finish(claim, null, OffsetDateTime.now(clock), retryAfter);
            } else {
                listings.finish(claim, quote.price(), quote.url(), OffsetDateTime.now(clock), null);
            }
        }
    }
}
