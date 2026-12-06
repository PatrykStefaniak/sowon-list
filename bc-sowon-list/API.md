# Store and deal APIs

## `GET /api/stores`

Returns an object with two arrays, both sorted by name:

```json
{
  "regionalStores": [
    {"id": "steam", "name": "Steam", "baseUrl": "https://store.steampowered.com", "searchAvailable": false}
  ],
  "usOnlyStores": [
    {"id": "cheapshark:1", "name": "Steam", "region": "US"}
  ]
}
```

Database stores are eligible for regional wishlist tracking, but are not yet searchable
and do not imply coverage for every country. CheapShark supplies only the active US
entries. A retailer may appear in both groups because its entries use different price
sources and IDs. A regional store's `baseUrl` may be null.

The `CheapShark-Catalog-Status` response header is `fresh`, `stale`, or `unavailable`.
The backend caches successful CheapShark catalogs for 15 minutes. On refresh failure
it can serve that snapshot for up to 24 hours from the last success. Without a usable
snapshot, `usOnlyStores` is empty and the database group is still returned. Database
failures are not masked.

## `GET /api/deals/search`

```text
/api/deals/search?title=portal&region=US&storeIds=cheapshark%3A1&storeIds=gog&maxPrice=19.99
```

- `title`: required, trimmed, 1–100 characters.
- `region`: required, uppercase two-letter market code. Only `US` can use CheapShark.
- `storeIds`: optional repeated parameter (one catalog ID per value; up to 50). Omit
  it for unfiltered search. Explicitly empty, unknown, inactive, or region-incompatible
  selections return HTTP 400 when they can be validated.
- `maxPrice`: optional inclusive price cap, from 0 to 1000. CheapShark deals are USD.

The response contains `deals` and `unsearchedStores` arrays. An unfiltered US search
asks CheapShark for all stores. If CheapShark IDs are selected, the backend searches
only those IDs. Any selected regional stores are reported as
`{"storeId":"gog","reason":"search_not_implemented"}`. An unfiltered non-US request
reports all regional stores as unsearched. A request that targets only regional stores
does not call CheapShark.

CheapShark results preserve the first page (up to 60), sorted by price. Each deal has
`dealID`, `gameID`, `title`, `storeID` (the raw provider ID), `storeId` (the catalog
ID), `salePrice`, `normalPrice`, rounded `savings`, `thumb`, nullable `rating`, `region`,
and `currency`. Keep the original `dealID` for CheapShark's redirect URL. The
backend enforces the exact price cap on returned deals even when CheapShark's
integer price filter cannot represent it.

An upstream search error, or one that prevents validating a selected US store,
returns an error instead of an empty successful result: HTTP 502 for upstream
failure or bad data, 504 for timeouts, or 503 with `Retry-After` during an upstream
rate-limit cooldown.
