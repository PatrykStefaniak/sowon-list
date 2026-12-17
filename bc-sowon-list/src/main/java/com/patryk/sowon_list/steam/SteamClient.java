package com.patryk.sowon_list.steam;

import static com.patryk.sowon_list.pricing.StorefrontHttp.badResponse;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.util.UriComponentsBuilder;

import com.patryk.sowon_list.pricing.ConfirmedOffer;
import com.patryk.sowon_list.pricing.ListingKey;
import com.patryk.sowon_list.pricing.PriceObservation;
import com.patryk.sowon_list.pricing.PricingMetrics;
import com.patryk.sowon_list.pricing.RegionalStoreAdapter;
import com.patryk.sowon_list.pricing.RegionalStores;
import com.patryk.sowon_list.pricing.StorefrontHttp;

import tools.jackson.databind.JsonNode;

@Component
@ConditionalOnProperty(name = "sowon.steam.enabled", havingValue = "true")
public final class SteamClient implements RegionalStoreAdapter {
    private static final Logger log = LoggerFactory.getLogger(SteamClient.class);
    private static final String STORE = "https://store.steampowered.com";
    private final StorefrontHttp http;
    private final PricingMetrics.Counters metrics;
    private final Clock clock;
    private final int batchSize;

    @Autowired
    SteamClient(@Value("${sowon.steam.batch-size:3}") int batchSize,
            @Value("${sowon.steam.requests-per-minute:30}") int requestsPerMinute, PricingMetrics metrics) {
        this(StorefrontHttp.clientBuilder().build(), Clock.systemUTC(), batchSize, requestsPerMinute, metrics);
    }

    SteamClient(RestClient client, Clock clock, int batchSize, int requestsPerMinute, PricingMetrics metrics) {
        if (batchSize < 1) {
            throw new IllegalArgumentException("Expected a positive Steam batch size.");
        }
        this.metrics = metrics.steam;
        this.http = new StorefrontHttp(client, clock, requestsPerMinute, this.metrics);
        this.clock = clock;
        this.batchSize = batchSize;
    }

    @Override
    public String storeId() {
        return "steam";
    }

    @Override
    public List<SearchPreview> search(String title, String region) {
        URI uri = UriComponentsBuilder.fromUriString(STORE + "/api/storesearch/")
                .queryParam("term", "{title}").queryParam("l", "english").queryParam("cc", country(region))
                .encode().buildAndExpand(title).toUri();
        JsonNode items = http.get(uri).path("items");
        if (!items.isArray()) {
            throw badResponse();
        }
        List<SearchPreview> results = new ArrayList<>();
        for (JsonNode item : items) {
            if (!"app".equals(text(item, "type")) || !item.path("price").isObject()) {
                continue;
            }
            String id = appId(item.path("id"));
            String name = text(item, "name");
            Price price = price(item.path("price"), region);
            if (id != null && name != null && price != null) {
                results.add(new SearchPreview(new ListingKey(storeId(), id, region), name, link(id),
                        text(item, "tiny_image"), price.currency(), price.current(), price.regular(), price.discount()));
            }
        }
        return List.copyOf(results);
    }

    @Override
    public Optional<ConfirmedOffer> confirm(String productId, String region) {
        requireProductId(productId);
        JsonNode result = details(productId, region, true).path(productId);
        if (!result.path("success").isBoolean()) {
            throw badResponse();
        }
        JsonNode data = result.path("data");
        if (!result.path("success").asBoolean() || (data.isArray() && data.isEmpty())) {
            return Optional.empty();
        }
        String title = text(data, "name");
        if (!productId.equals(appId(data.path("steam_appid"))) || title == null || text(data, "type") == null) {
            throw badResponse();
        }
        if (!"game".equals(text(data, "type")) || !data.hasNonNull("price_overview")) {
            return Optional.empty();
        }
        Price price = price(data.path("price_overview"), region);
        if (price == null) {
            throw badResponse();
        }
        var quote = new PriceObservation(new ListingKey(storeId(), productId, region), price.currency(),
                price.current(), OffsetDateTime.now(clock));
        return Optional.of(new ConfirmedOffer(quote, link(productId), title, text(data, "header_image"), null));
    }

    @Override
    public int refreshBatchSize() {
        return batchSize;
    }

    @Override
    public List<PriceObservation> refresh(Set<String> productIds, String region) {
        List<String> ids = List.copyOf(productIds);
        ids.forEach(this::requireProductId);
        List<PriceObservation> observations = new ArrayList<>();
        for (int start = 0; start < ids.size(); start += batchSize) {
            List<String> batch = ids.subList(start, Math.min(start + batchSize, ids.size()));
            JsonNode results = details(String.join(",", batch), region, false);
            OffsetDateTime checkedAt = OffsetDateTime.now(clock);
            for (String id : batch) {
                JsonNode result = results.path(id);
                JsonNode success = result.path("success");
                if (!success.isBoolean() || !success.asBoolean()) {
                    continue;
                }
                JsonNode data = result.path("data");
                if (data.has("steam_appid") && !id.equals(appId(data.path("steam_appid")))) {
                    continue;
                }
                JsonNode overview = data.path("price_overview");
                Price price = price(overview, region);
                if (price != null) {
                    observations.add(new PriceObservation(new ListingKey(storeId(), id, region),
                            price.currency(), price.current(), checkedAt));
                }
            }
        }
        metrics.missingQuotes(ids.size() - observations.size());
        return List.copyOf(observations);
    }

    private JsonNode details(String ids, String region, boolean includeMetadata) {
        var uri = UriComponentsBuilder.fromUriString(STORE + "/api/appdetails")
                .queryParam("appids", ids).queryParam("cc", country(region));
        if (includeMetadata) {
            uri.queryParam("l", "english");
        }
        uri.queryParam("filters", includeMetadata ? "basic,price_overview" : "price_overview");
        JsonNode result = http.get(uri.build().toUri());
        if (!result.isObject()) {
            throw badResponse();
        }
        return result;
    }

    private String country(String region) {
        if (!RegionalStores.markets(storeId()).containsKey(region)) {
            throw new IllegalArgumentException("Unsupported Steam market.");
        }
        return region.toLowerCase(Locale.ROOT);
    }

    private Price price(JsonNode node, String region) {
        String currency = text(node, "currency");
        if (currency != null && !currency.equals(RegionalStores.markets(storeId()).get(region))) {
            metrics.currencyMismatch();
            log.warn("Unexpected Steam currency in {}; review market settings", region);
            return null;
        }
        BigDecimal current = amount(node.path("final"));
        BigDecimal regular = amount(node.path("initial"));
        if (currency == null || current == null || regular == null || current.compareTo(regular) > 0) {
            return null;
        }
        return new Price(currency, current, regular);
    }

    // Steam sends hundredths even for JPY. Never parse localized display strings.
    private static BigDecimal amount(JsonNode node) {
        if (!node.isIntegralNumber() || !node.canConvertToLong()) {
            return null;
        }
        BigDecimal amount = BigDecimal.valueOf(node.longValue(), 2);
        return PriceObservation.isValidPrice(amount) ? amount : null;
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.path(field);
        return value.isString() && !value.asString().isBlank() ? value.asString() : null;
    }

    private static String appId(JsonNode id) {
        return id.isIntegralNumber() && id.canConvertToLong() && id.longValue() > 0 && id.longValue() <= 0xffffffffL
                ? id.asString() : null;
    }

    @Override
    public void requireProductId(String id) {
        if (id == null || !id.matches("[1-9][0-9]{0,9}") || Long.parseLong(id) > 0xffffffffL) {
            throw new IllegalArgumentException("Expected a positive Steam app ID.");
        }
    }

    private static String link(String id) {
        return STORE + "/app/" + id + "/";
    }

    private record Price(String currency, BigDecimal current, BigDecimal regular) {
        BigDecimal discount() {
            return regular.signum() == 0 ? BigDecimal.ZERO : regular.subtract(current).movePointRight(2)
                    .divide(regular, 0, RoundingMode.HALF_UP);
        }
    }
}
