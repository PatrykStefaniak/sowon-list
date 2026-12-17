package com.patryk.sowon_list.wishlist;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Gatherers;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.patryk.sowon_list.pricing.ListingKey;
import com.patryk.sowon_list.pricing.ListingObservation;
import com.patryk.sowon_list.pricing.RegionalStoreAdapter;
import com.patryk.sowon_list.pricing.RegionalStores;
import com.patryk.sowon_list.pricing.StorefrontHttp;
import com.patryk.sowon_list.wishlist.ListingRefreshRepository.Claim;

@Component
@ConditionalOnProperty(name = "sowon.pricing.refresh-enabled", havingValue = "true")
class PriceRefreshScheduler {
    private static final Logger log = LoggerFactory.getLogger(PriceRefreshScheduler.class);
    private final RegionalStores registry;
    private final ListingRefreshRepository listings;
    private final CheapSharkRefresh cheapShark;
    private final Set<String> stores;
    private final Clock clock;

    @Autowired
    PriceRefreshScheduler(RegionalStores registry, ListingRefreshRepository listings, CheapSharkRefresh cheapShark,
            @Value("${sowon.pricing.refresh-stores:steam,gog}") Set<String> stores) {
        this(registry, listings, cheapShark, stores, Clock.systemUTC());
    }

    PriceRefreshScheduler(RegionalStores registry, ListingRefreshRepository listings, CheapSharkRefresh cheapShark,
            Set<String> stores, Clock clock) {
        this.registry = registry;
        this.listings = listings;
        this.cheapShark = cheapShark;
        this.stores = stores;
        this.clock = clock;
    }

    @Scheduled(fixedDelayString = "${sowon.pricing.poll-interval:PT1M}",
            initialDelayString = "${sowon.pricing.poll-interval:PT1M}")
    void poll() {
        for (String store : stores) {
            if ("cheapshark".equals(store)) {
                cheapShark.poll(clock);
                continue;
            }
            var markets = registry.activeMarkets(store);
            if (markets.isEmpty()) {
                continue;
            }
            var groups = listings.claim(store, markets.keySet(), now()).stream()
                    .collect(Collectors.groupingBy(c -> c.key().region(), LinkedHashMap::new, Collectors.toList()));
            OffsetDateTime cooldown = null;
            for (var entry : groups.entrySet()) {
                String region = entry.getKey();
                var adapter = registry.adapter(store, region).orElseThrow();
                for (var batch : entry.getValue().stream().gather(Gatherers.windowFixed(adapter.refreshBatchSize()))
                        .toList()) {
                    cooldown = refresh(adapter, region, markets.get(region), batch, cooldown);
                }
            }
        }
    }

    private OffsetDateTime refresh(RegionalStoreAdapter adapter, String region, String currency, List<Claim> batch,
            OffsetDateTime cooldown) {
        List<Claim> watched = listings.stillWatched(batch, now());
        Set<String> products = new LinkedHashSet<>();
        for (Claim claim : watched) {
            ListingKey key = claim.key();
            if (!currency.equals(claim.currency())) {
                log.warn("Listing {} has a different currency than {}; review market settings", key, currency);
                continue;
            }
            try {
                adapter.requireProductId(key.productId());
                products.add(key.productId());
            } catch (IllegalArgumentException invalid) {
                log.warn("Invalid product ID on listing {}", claim.id());
            }
        }

        Map<ListingKey, ListingObservation> observations = new LinkedHashMap<>();
        if (!products.isEmpty() && (cooldown == null || !cooldown.isAfter(now()))) {
            try {
                // No transaction or row lock spans the call to the retailer.
                for (var observation : adapter.refresh(products, region)) {
                    observations.put(observation.key(), observation);
                }
            } catch (StorefrontHttp.Unavailable failure) {
                log.warn("Price refresh failed for {} in {}: {}", adapter.storeId(), region, failure.status());
                if (failure.retryAt() != null) {
                    cooldown = failure.retryAt().atOffset(ZoneOffset.UTC);
                }
            }
        }
        for (Claim claim : watched) {
            listings.finish(claim, observations.get(claim.key()), now(), cooldown);
        }
        return cooldown;
    }

    private OffsetDateTime now() {
        return OffsetDateTime.now(clock);
    }
}
