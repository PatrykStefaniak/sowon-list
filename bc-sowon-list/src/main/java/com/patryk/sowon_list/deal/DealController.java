package com.patryk.sowon_list.deal;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

import org.springframework.http.HttpHeaders;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.patryk.sowon_list.cheapshark.CheapSharkClient.UnavailableException;
import com.patryk.sowon_list.deal.DealSearchService.SearchResponse;

@RestController
public class DealController {
    private final DealSearchService search;

    DealController(DealSearchService search) {
        this.search = search;
    }

    @GetMapping("/api/deals/search")
    public SearchResponse searchDeals(@RequestParam("title") String title, @RequestParam("region") String region,
            @RequestParam(name = "maxPrice", required = false) BigDecimal maxPrice,
            @RequestParam MultiValueMap<String, String> parameters) {
        // Keep explicitly empty store filters instead of letting list binding treat them as omitted.
        return search.search(title, region, parameters.getOrDefault("storeIds", List.of()), maxPrice);
    }

    @ExceptionHandler(UnavailableException.class)
    public ResponseEntity<ProblemDetail> cheapSharkUnavailable(UnavailableException failure) {
        var response = ResponseEntity.status(failure.status());
        Long retryAfter = failure.retryAfterSeconds(Instant.now());
        if (retryAfter != null) {
            response.header(HttpHeaders.RETRY_AFTER, retryAfter.toString());
        }
        return response.body(ProblemDetail.forStatusAndDetail(failure.status(), failure.getMessage()));
    }
}
