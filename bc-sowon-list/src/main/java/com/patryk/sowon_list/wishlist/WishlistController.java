package com.patryk.sowon_list.wishlist;

import java.math.BigDecimal;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Digits;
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
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.patryk.sowon_list.auth.PasswordAccounts.AccountPrincipal;
import com.patryk.sowon_list.cheapshark.CheapSharkClient;
import com.patryk.sowon_list.wishlist.WishlistRepository.WishlistItem;
import com.patryk.sowon_list.wishlist.WishlistService.SavedItem;

@RestController
class WishlistController {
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

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<ProblemDetail> itemError(ResponseStatusException failure) {
        return ResponseEntity.status(failure.getStatusCode()).body(failure.getBody());
    }

    record AddRequest(@NotEmpty @Size(max = 10) List<@NotNull @Valid AddItem> items) {}

    record AddItem(
            @NotNull @Size(max = 32) @Pattern(regexp = CheapSharkClient.STORE_ID_PREFIX + "[0-9]+") String storeId,
            @NotNull @Size(max = 256) @Pattern(regexp = "(?:[A-Za-z0-9+/_=-]|%(?:2[BbFf]|3[Dd]))++") String dealId,
            @NotNull @Pattern(regexp = CheapSharkClient.REGION) String region,
            @Digits(integer = 8, fraction = 2) @PositiveOrZero BigDecimal targetPrice) {}

    record AddResponse(List<SavedItem> items) {}

    record ListResponse(List<WishlistItem> items) {}
}
