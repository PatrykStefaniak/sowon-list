package com.patryk.sowon_list.deal;

import java.math.BigDecimal;
import java.util.List;

import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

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
}
