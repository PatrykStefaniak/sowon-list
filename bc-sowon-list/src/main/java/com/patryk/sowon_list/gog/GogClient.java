package com.patryk.sowon_list.gog;

import static com.patryk.sowon_list.pricing.StorefrontHttp.badResponse;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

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
@ConditionalOnProperty(name = "sowon.gog.enabled", havingValue = "true")
public final class GogClient implements RegionalStoreAdapter {
    private static final Logger log = LoggerFactory.getLogger(GogClient.class);
    private static final String CATALOG = "https://catalog.gog.com/v1/catalog";
    private static final String PRODUCTS = "https://api.gog.com/products/";
    private static final Pattern PRODUCT_ID = Pattern.compile("[1-9][0-9]{0,19}");
    private static final Pattern LISTING = Pattern.compile(
            "https://(?:www\\.)?gog\\.com/(?:[a-z]{2}(?:-[a-zA-Z]{2})?/)?game/[a-zA-Z0-9_-]+/?");
    private static final Pattern IMAGE = Pattern.compile(
            "https://images(?:-[0-9]+)?\\.gog-statics\\.com/[a-zA-Z0-9_.-]+");
    private final StorefrontHttp http;
    private final PricingMetrics.Counters metrics;
    private final Clock clock;

    @Autowired
    GogClient(@Value("${sowon.gog.requests-per-minute:30}") int requestsPerMinute, PricingMetrics metrics) {
        this(StorefrontHttp.clientBuilder().build(), Clock.systemUTC(), requestsPerMinute, metrics);
    }

    GogClient(RestClient client, Clock clock, int requestsPerMinute, PricingMetrics metrics) {
        this.metrics = metrics.gog;
        this.http = new StorefrontHttp(client, clock, requestsPerMinute, this.metrics);
        this.clock = clock;
    }

    @Override
    public String storeId() {
        return "gog";
    }

    @Override
    public List<SearchPreview> search(String title, String region) {
        String currency = currencyFor(region);
        URI uri = UriComponentsBuilder.fromUriString(CATALOG)
                .queryParam("limit", 8).queryParam("query", "{title}")
                .queryParam("countryCode", region).queryParam("currencyCode", currency)
                .queryParam("locale", "en-US").encode().buildAndExpand(title).toUri();
        JsonNode products = http.get(uri).path("products");
        if (!products.isArray()) {
            throw badResponse();
        }
        List<SearchPreview> results = new ArrayList<>();
        for (JsonNode product : products) {
            // GOG also labels some base games as "pack". Identity comes from the ID, not the title.
            String id = productId(product);
            String name = text(product, "title");
            String url = listing(product.path("storeLink"));
            JsonNode price = product.path("price");
            JsonNode sale = price.path("finalMoney");
            JsonNode base = price.path("baseMoney");
            if (!currency.equals(text(sale, "currency")) || !currency.equals(text(base, "currency"))) {
                if (sale.hasNonNull("currency") || base.hasNonNull("currency")) {
                    metrics.currencyMismatch();
                }
                continue;
            }
            BigDecimal current = catalogAmount(sale);
            BigDecimal regular = catalogAmount(base);
            if (id == null || name == null || url == null || current == null || regular == null
                    || current.compareTo(regular) > 0) {
                continue;
            }
            String cover = image(text(product, "coverVertical"));
            if (cover == null) {
                cover = image(text(product, "coverHorizontal"));
            }
            BigDecimal discount = regular.signum() == 0 ? BigDecimal.ZERO : regular.subtract(current)
                    .movePointRight(2).divide(regular, 0, RoundingMode.HALF_UP);
            results.add(new SearchPreview(new ListingKey(storeId(), id, region), name, url, cover,
                    currency, current, regular, discount));
        }
        return List.copyOf(results);
    }

    @Override
    public Optional<ConfirmedOffer> confirm(String productId, String region) {
        requireProductId(productId);
        String currency = currencyFor(region);
        return http.find(URI.create(PRODUCTS + productId)).flatMap(product -> {
            String title = text(product, "title");
            String url = listing(product.path("links").path("product_card"));
            if (!productId.equals(productId(product)) || title == null || url == null) {
                throw badResponse();
            }
            String cover = image(text(product.path("images"), "logo2x"));
            LocalDate released = releaseDate(text(product, "release_date"));
            return quote(productId, region, currency)
                    .map(price -> new ConfirmedOffer(price, url, title, cover, released));
        });
    }

    @Override
    public List<PriceObservation> refresh(Set<String> productIds, String region) {
        String currency = currencyFor(region);
        productIds.forEach(this::requireProductId);
        List<PriceObservation> results = new ArrayList<>();
        for (String id : productIds) {
            quote(id, region, currency).ifPresent(results::add);
        }
        metrics.missingQuotes(productIds.size() - results.size());
        return List.copyOf(results);
    }

    private Optional<PriceObservation> quote(String id, String region, String currency) {
        URI uri = URI.create(PRODUCTS + id + "/prices?countryCode=" + region);
        return http.find(uri).flatMap(body -> {
            JsonNode product = body.path("_links").path("product").path("href");
            JsonNode prices = body.path("_embedded").path("prices");
            if ((!product.isMissingNode() && !(PRODUCTS + id).equals(product.asString(null))) || !prices.isArray()) {
                throw badResponse();
            }
            PriceObservation match = null;
            for (JsonNode price : prices) {
                if (!currency.equals(text(price.path("currency"), "code"))) {
                    continue;
                }
                // A country may offer multiple currencies. Never guess between competing quotes.
                BigDecimal current = priceAmount(text(price, "finalPrice"), currency);
                BigDecimal regular = priceAmount(text(price, "basePrice"), currency);
                if (match != null || current.compareTo(regular) > 0) {
                    throw badResponse();
                }
                match = new PriceObservation(new ListingKey(storeId(), id, region), currency, current,
                        OffsetDateTime.now(clock));
            }
            if (match == null && !prices.isEmpty()) {
                metrics.currencyMismatch();
                log.warn("GOG price in {} lacks {}; review market settings", region, currency);
            }
            return Optional.ofNullable(match);
        });
    }

    private String currencyFor(String region) {
        String currency = RegionalStores.markets(storeId()).get(region);
        if (currency == null) {
            throw new IllegalArgumentException("Unsupported GOG market.");
        }
        return currency;
    }

    private static BigDecimal catalogAmount(JsonNode money) {
        String amount = text(money, "amount");
        if (amount == null || !amount.matches("[0-9]+(?:\\.[0-9]+)?")) {
            return null;
        }
        BigDecimal value = new BigDecimal(amount);
        return PriceObservation.isValidPrice(value) ? value.setScale(2) : null;
    }

    // Unlike the catalog, the by-ID API uses hundredths with a currency suffix, including JPY.
    private BigDecimal priceAmount(String money, String currency) {
        if (money == null || !money.matches("[0-9]{1,10} [A-Z]{3}")) {
            throw badResponse();
        }
        if (!money.endsWith(" " + currency)) {
            metrics.currencyMismatch();
            throw badResponse();
        }
        return new BigDecimal(money.substring(0, money.indexOf(' '))).movePointLeft(2);
    }

    @Override
    public void requireProductId(String id) {
        if (id == null || !PRODUCT_ID.matcher(id).matches()) {
            throw new IllegalArgumentException("Expected a positive GOG product ID.");
        }
    }

    private static String productId(JsonNode product) {
        JsonNode id = product.path("id");
        if (!id.isString() && !id.isIntegralNumber()) {
            return null;
        }
        String value = id.asString();
        return PRODUCT_ID.matcher(value).matches() ? value : null;
    }

    private static String listing(JsonNode node) {
        return node.isString() && LISTING.matcher(node.asString()).matches() ? node.asString() : null;
    }

    private static String image(String url) {
        if (url == null) {
            return null;
        }
        String absolute = url.startsWith("//") ? "https:" + url : url;
        return IMAGE.matcher(absolute).matches() ? absolute : null;
    }

    private static LocalDate releaseDate(String timestamp) {
        if (timestamp == null || timestamp.length() < 10) {
            return null;
        }
        try {
            return LocalDate.parse(timestamp.substring(0, 10));
        } catch (DateTimeParseException ignored) {
            return null;
        }
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.path(field);
        return value.isString() && !value.asString().isBlank() ? value.asString() : null;
    }
}
