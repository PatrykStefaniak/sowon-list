package com.patryk.sowon_list.wishlist;

import java.math.BigDecimal;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.ErrorResponseException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.patryk.sowon_list.auth.PasswordAccounts.AccountPrincipal;
import com.patryk.sowon_list.pricing.ListingKey;
import com.patryk.sowon_list.wishlist.WishlistRepository.WishlistItem;
import com.patryk.sowon_list.wishlist.WishlistService.SavedItem;

import tools.jackson.core.JsonParser;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.ValueDeserializer;
import tools.jackson.databind.annotation.JsonDeserialize;

@RestController
class WishlistController {
    private static final String LISTING_ID_PATTERN = "[^\\x00]+";
    private static final String REGION_CODE_PATTERN = "[A-Z]{2}";

    private final WishlistService wishlist;
    private final WishlistRepository items;

    WishlistController(WishlistService wishlist, WishlistRepository items) {
        this.wishlist = wishlist;
        this.items = items;
    }

    @GetMapping("/api/wishlist/items")
    ResponseEntity<ListResponse> list(@AuthenticationPrincipal AccountPrincipal account) {
        if (account == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new ListResponse(items.findItems(account.id())));
    }

    @PostMapping(path = "/api/wishlist/items", consumes = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<AddResponse> add(@AuthenticationPrincipal AccountPrincipal account,
            @Valid @RequestBody AddRequest request) {
        if (account == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        List<SavedItem> items = wishlist.add(account, request.items());
        HttpStatus status = items.stream().anyMatch(item -> item.status().equals("added"))
                ? HttpStatus.CREATED : HttpStatus.OK;
        return ResponseEntity.status(status).body(new AddResponse(items));
    }

    @PatchMapping(path = "/api/wishlist/items", consumes = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<WishlistItem> updateTarget(@AuthenticationPrincipal AccountPrincipal account,
            @RequestParam("storeId") @NotBlank @Pattern(regexp = LISTING_ID_PATTERN) String storeId,
            @RequestParam("productId") @NotBlank @Pattern(regexp = LISTING_ID_PATTERN) String productId,
            @RequestParam("region") @Pattern(regexp = REGION_CODE_PATTERN) String region,
            @Valid @RequestBody UpdateTargetRequest request) {
        if (account == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        var item = wishlist.updateTarget(account, new ListingKey(storeId, productId, region), request.targetPrice());
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(item);
    }

    @DeleteMapping("/api/wishlist/items")
    ResponseEntity<Void> delete(@AuthenticationPrincipal AccountPrincipal account,
            @RequestParam("storeId") @NotBlank @Pattern(regexp = LISTING_ID_PATTERN) String storeId,
            @RequestParam("productId") @NotBlank @Pattern(regexp = LISTING_ID_PATTERN) String productId,
            @RequestParam("region") @Pattern(regexp = REGION_CODE_PATTERN) String region) {
        if (account == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        wishlist.delete(account, new ListingKey(storeId, productId, region));
        return ResponseEntity.noContent().build();
    }

    @ExceptionHandler(ErrorResponseException.class)
    ResponseEntity<ProblemDetail> itemError(ErrorResponseException failure) {
        return ResponseEntity.status(failure.getStatusCode()).headers(failure.getHeaders()).body(failure.getBody());
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<ProblemDetail> invalidRequest(MethodArgumentNotValidException failure) {
        ProblemDetail body = failure.getBody();
        var field = failure.getBindingResult().getFieldError();
        if (field != null && field.getField().startsWith("items[")) {
            String path = field.getField();
            body.setProperty("itemIndex", Integer.parseInt(path.substring(6, path.indexOf(']'))));
        }
        return ResponseEntity.badRequest().body(body);
    }

    record AddRequest(@NotEmpty @Size(max = 10) List<@NotNull @Valid AddItem> items) {}

    record AddItem(
            @NotNull @Size(max = 32) @Pattern(regexp = "cheapshark:[0-9]+|[a-z][a-z0-9-]*") String storeId,
            @Size(max = 256) @Pattern(regexp = "(?:[A-Za-z0-9+/_=-]|%(?:2[BbFf]|3[Dd]))++") String dealId,
            @Pattern(regexp = "[1-9][0-9]{0,19}") String productId,
            @NotNull @Pattern(regexp = REGION_CODE_PATTERN) String region,
            @JsonDeserialize(using = TargetPriceDeserializer.class)
            @Digits(integer = 8, fraction = 2) @PositiveOrZero BigDecimal targetPrice) {}

    record AddResponse(List<SavedItem> items) {}

    record ListResponse(List<WishlistItem> items) {}

    record UpdateTargetRequest(
            @JsonProperty(value = "targetPrice", required = true)
            @JsonDeserialize(using = TargetPriceDeserializer.class)
            @Digits(integer = 8, fraction = 2) @PositiveOrZero BigDecimal targetPrice) {}

    static final class TargetPriceDeserializer extends ValueDeserializer<BigDecimal> {
        @Override
        public BigDecimal deserialize(JsonParser parser, DeserializationContext context) {
            if (!parser.currentToken().isNumeric()) {
                return context.reportInputMismatch(BigDecimal.class, "targetPrice must be a JSON number or null.");
            }
            return parser.getDecimalValue();
        }
    }
}
