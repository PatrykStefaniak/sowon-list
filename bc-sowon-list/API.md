# SowonList API

## `GET /api/stores`

Returns an object with two arrays, both sorted by name:

```json
{
  "regionalStores": [
    {"id": "steam", "name": "Steam", "baseUrl": "https://store.steampowered.com", "searchAvailable": false, "markets": {}}
  ],
  "usOnlyStores": [
    {"id": "cheapshark:2", "name": "GamersGate", "region": "US"}
  ]
}
```

Only enabled database rows are returned. Regional stores expose `markets` as a
country → tracking currency object, for example `{"GB":"GBP","JP":"JPY"}`.
`searchAvailable` is true when an adapter is active with configured markets.
Use the selected country's key to check eligibility; a store need not sell every
game there. Disabled adapters and Epic have empty markets and remain unsearchable.
`baseUrl` may be null. The US-only group contains only active CheapShark
sellers with an enabled `source = 'cheapshark'` store row. Regional Steam, GOG, and
Epic are not included in the CheapShark allowlist. An allowed seller's deal can still
redeem on Steam: eligibility depends on the seller, not the redemption platform.

The `CheapShark-Catalog-Status` response header is `fresh`, `stale`, or `unavailable`.
The backend caches successful CheapShark catalogs for 15 minutes. On refresh failure
it can serve that snapshot for up to 24 hours from the last success. Without a usable
snapshot, `usOnlyStores` is empty and the database group is still returned. Database
failures are not masked.

### Regional search configuration

Enable `sowon.steam.enabled=true` or `sowon.gog.enabled=true` independently
(defaults off). Each switch enables regional search and verified wishlist adds
for its store. Disabling it does not hide existing wishlist items.
Leave them off for clients that only understand CheapShark results. Neither
store requires a login, key or catalog import for these requests.

Both adapters currently support AU/AUD, BR/BRL, CA/CAD, CH/CHF, GB/GBP, JP/JPY,
MX/MXN, NZ/NZD, PL/PLN, US/USD and EUR for DE, ES, FR, IT, NL and PT. Each
country has its own listing even when currencies match. These are tested
SowonList markets, not exhaustive provider coverage.

All three pricing clients use a 2-second connect and 5-second read timeout.
Anonymous storefront responses are not guaranteed API contracts. Verify terms,
permitted polling frequency and linking requirements before production use.

### Steam adapter

`sowon.steam.batch-size` defaults to 3 app IDs per country for price refresh.
`sowon.steam.requests-per-minute` defaults to 30 requests per backend instance
across all Steam operations. Both must be positive. These are local settings,
not published Steam quotas. An upstream 429 also pauses Steam requests until
`Retry-After` expires (30 seconds if missing or invalid).

### GOG adapter

Search uses the GOG catalog; confirmation retrieves product metadata and a
country price by product ID. Refresh uses one price request per product and
country, without reloading metadata. Only the configured currency is accepted;
a missing quote is neither a zero price nor a reason to use another currency.

`sowon.gog.requests-per-minute` is a positive per-instance budget (default 30)
shared by the catalog and product hosts. Both honor the same GOG 429 cooldown,
independent of Steam. This is a local budget, not a published quota.

The regular Maven tests use mock storefronts. To check the live Polish offer
for Cyberpunk 2077, run `.\mvnw.cmd test "-Dtest=GogLiveIT"` from the backend
module. This makes four anonymous requests and compares the catalog, confirmed
and refreshed amounts without hardcoding a price. It does not save a listing.
For both stores, run `.\mvnw.cmd test "-Dtest=RegionalMarketsLiveIT" "-Dmarkets=GB,CA"`
with a short comma-separated list. This makes three Steam and four GOG requests
per market. Stay within the configured per-minute budgets across runs.

## `GET /api/deals/search`

```text
/api/deals/search?title=portal&region=US&storeIds=cheapshark%3A2&storeIds=gog&maxPrice=19.99
```

- `title`: required, trimmed, 1–100 characters.
- `region`: required, uppercase two-letter market code. Only `US` can use CheapShark.
- `storeIds`: optional repeated parameter (one catalog ID per value; up to 50). Omit
  it for unfiltered search. Explicitly empty, unknown, inactive, or region-incompatible
  selections return HTTP 400 when they can be validated.
- `maxPrice`: optional inclusive cap in the selected market's currency. Range
  0–1000 for US (unchanged), 0–99999999.99 elsewhere, including JPY. No conversion.

Unfiltered searches query supported regional adapters and, only in US, eligible
CheapShark sellers. Explicit selections are deduplicated and never broadened.
Direct-only searches do not consult CheapShark, even in US. Selecting a disabled
database row or an active adapter in an unsupported country returns 400.
This endpoint does not save products, listings, history or wishlist entries.

Example direct result (illustrative, not a live quote):

```json
{
  "deals": [{
    "storeId": "steam", "productId": "620", "title": "Portal 2",
    "url": "https://store.steampowered.com/app/620/",
    "salePrice": 40.49, "normalPrice": 40.49, "savings": 0,
    "thumb": null, "rating": null, "region": "PL", "currency": "PLN"
  }],
  "unsearchedStores": [{"storeId":"epic-games","reason":"search_not_implemented"}]
}
```

All results include the fields above. `thumb` and `rating` can be null.
`savings` is a rounded percentage. Use `(storeId, productId, region)` for the
listing and `url` for its link. Only CheapShark results additionally include
`dealID`, `gameID` (same as `productId`) and raw seller `storeID`. Preserve
`dealID` unchanged for wishlist adds. Their `url` is a CheapShark redirect.
Direct results have no provider IDs; do not send them to the CheapShark add flow.

CheapShark contributes up to 60 results from its first page. The backend filters
all prices exactly, groups by currency and sorts within each currency by sale
price, store ID, product ID and URL. Separate sellers and editions stay separate.

`unsearchedStores` reports skipped or failed stores, ordered by catalog ID:

| Reason | Meaning |
| --- | --- |
| `search_not_implemented` | No integration (e.g. Epic). |
| `search_disabled` | Adapter switched off. |
| `unsupported_region` | An unfiltered search skipped an unsupported market. |
| `upstream_error` | Provider or response failure. |
| `timeout` | Provider timed out. |
| `temporarily_unavailable` | Cooldown or local search capacity reached. |

Unfiltered US searches omit inactive adapters as before. If the US catalog is
unavailable, affected sellers are the selected or locally enabled CheapShark IDs.
A successful provider with no matches counts as a success. If at least one
provider succeeds, return 200 even if others fail. If all attempted providers
fail, return 503 with the longest applicable `Retry-After` in seconds, otherwise
504 for a timeout or 502 for other failures. Skipped stores alone do not count
as attempted providers. Database errors are never hidden as partial success.

## Background price refresh

The scheduler is **off by default**, independently of the Steam and GOG
adapter switches. To opt in locally, set these Spring properties in
[application.properties](src/main/resources/application.properties) and restart
the backend. Only the first line is needed to enable direct polling for
enabled adapters; the rest show defaults.

```properties
sowon.pricing.refresh-enabled=true
sowon.pricing.refresh-stores=steam,gog
sowon.pricing.poll-interval=PT1M
sowon.pricing.refresh-interval=PT12H
```

The poll interval is the wait before the first scan and between completed
scans. It is not the price-check frequency. A confirmed add or refresh sets
`next_check_at` to the observation time plus the refresh interval. Changing
the interval does not rewrite existing due dates. Remove a source from
`refresh-stores` to pause it without disabling its search or adds.
Removing the last watcher stops future requests, not history retention.

Each scan claims up to eight due listings per enabled direct store in supported
countries. The two-minute claim uses `next_check_at`, so another worker can
recover abandoned work. Steam groups IDs by country and batch size; GOG
checks one ID at a time. Both share the corresponding client's request
budget with search and adds. No database lock spans a retailer request.

**CheapShark is an explicit opt-in.** To include it, replace the store list with
`sowon.pricing.refresh-stores=steam,gog,cheapshark` (or just `cheapshark`
for US sellers only). No key, migration or re-adding saved games is needed.
Only due, watched US/USD listings at locally enabled sellers in a fresh
CheapShark store snapshot qualify. An idle scan makes no CheapShark requests.
With demand, each scan uses at most one `GET /games?ids=...` price request
for up to 25 distinct game IDs across sellers and users. The seller catalog
is cached separately. A match requires both the saved game ID and seller ID;
an updated deal ID replaces the CheapShark redirect even if the price is unchanged.
An absent, malformed or ambiguous offer keeps the previous price and link.
CheapShark never supplies a fallback for a direct store. Its HTTP 429 cooldown
is shared with search, adds and the seller catalog.

[CheapShark's usage notes](https://apidocs.cheapshark.com/) favor user-driven
queries, warn against excessive automated catalog collection and require
CheapShark deal links. They do not specify an approved recurring polling rate.
Confirm the intended usage and link requirements before production rollout.

A confirmed price updates freshness and availability. Only the first price
and subsequent changes append history. Explicit unavailability retains the
last price and remains eligible for rechecking. No current refresh source
provides a verified delisting signal on its price endpoint, so missing
or invalid quotes do not mark a listing unavailable. Failures retain the
previous price, currency, availability and last confirmed timestamp. Retries
back off from five minutes to an hour based on how overdue the listing is,
respect longer provider cooldowns and add up to one minute of jitter.

### Pricing monitoring and rollout

The backend writes INFO summaries to the `PricingReport` logger every
`sowon.pricing.report-interval` (default `PT15M`, also the initial delay).
For a local check, set it to `PT1M` and restart. This is independent of
polling: it reads the queue but never makes an external call or claims work.
No new HTTP endpoint, credentials or monitoring service is required.

| Log field | Meaning |
|---|---|
| `requests`, `meanMs`, `maxMs` | Completed outbound requests and mean/maximum elapsed milliseconds including decoding, across search, confirmation, catalog and refresh. |
| `failures`, `throttled`, `blocked` | HTTP/client errors (including 404 and 429), the subset returning 429, and calls stopped locally by a budget or cooldown before sending. |
| `missingQuotes`, `currencyMismatches` | Requested listings omitted from completed refresh results, and rejected currency mismatches across operations. A mismatched refresh can count in both. |
| `watched`, `due`, `oldestDueSeconds` | Listings with at least one watcher, those due now, and the age of the oldest due time (zero if none). |
| `stale` | Watched listings never checked or last checked at least one refresh interval ago, even during a retry or lease. |

Request counters reset each report and on restart. They are per instance and
source (`steam`, `gog`, `cheapshark`); a shared CheapShark request is counted
once. Queue figures are database snapshots per enabled seller, including
paused sources, with unwatched listings excluded. Do not sum those snapshots
across instances. Reports contain no accounts, search terms or listing IDs.

1. Deploy the compatible frontend before enabling a direct store. Enable one
   adapter at a time with polling off. For example, check
   `GET /api/deals/search?title=Portal%202&region=PL&storeIds=steam` or
   `GET /api/deals/search?title=Cyberpunk%202077&region=ES&storeIds=gog`.
   Compare the saved edition, market and currency with the storefront in
   that country; don't compare a different account market or a converted price.
2. With usage terms confirmed, enable refresh for that source only. Watch
   successive reports. A growing oldest due age suggests capacity or eligibility
   problems. Rising stale counts with few due items can indicate repeated
   retries. Check provider errors, country mappings and the configured store
   list before increasing budgets. Back off on 429s; never substitute a quote.
3. To roll back, remove the source from `sowon.pricing.refresh-stores`, or set
   `sowon.pricing.refresh-enabled=false` for all workers. To also stop direct
   search and confirmation, set `sowon.steam.enabled=false` or
   `sowon.gog.enabled=false`. Restart each instance. Existing wishlist reads,
   targets and history do not depend on these switches. Re-enabling picks up
   due work; no data reset or migration is needed.

**Optional live acceptance test** (local development PostgreSQL only): run
`.\mvnw.cmd test "-Dtest=StoreRolloutLiveIT"` from the backend. It creates a
uniquely named test schema through Flyway, uses two test users per source,
and drops that schema after the tests. The database role needs schema creation
rights. This calls real storefronts for Steam PL, GOG ES and a CheapShark US
seller. It checks search against saved and refreshed prices, shared listings,
history, reads with automatic scheduling disabled, and no refresh after both
users remove the item. Prices are compared within a run, not against constants.
The normal test suite excludes live checks.

## `GET /api/wishlist/items`

Use this endpoint to load the signed-in account's full wishlist. Send a
same-origin request with the session cookie; no query parameters, request body,
or CSRF token are needed. Returns `401` if signed out and `200` with
`Cache-Control: no-store` on success. Items are ordered newest first, with a
stable order for ties. An empty wishlist returns `{ "items": [] }`.

```json
{
  "items": [
    {
      "storeId": "cheapshark:2",
      "productId": "12345",
      "region": "US",
      "storeName": "GamersGate",
      "title": "Example Game",
      "coverUrl": null,
      "url": "https://www.cheapshark.com/redirect?dealID=example%3D",
      "currency": "USD",
      "currentPrice": 12.99,
      "targetPrice": null,
      "isAvailable": true,
      "lastCheckedAt": "2026-12-13T18:59:58Z",
      "addedAt": "2026-12-13T19:00:00Z"
    }
  ]
}
```

Use `(storeId, productId, region)` as the item key, and use `url` directly for
the store link. Prices are JSON numbers in the listed `currency`. `coverUrl`,
`currentPrice`, `targetPrice`, and `lastCheckedAt` can be null. A null
`currentPrice` means no price is stored, not that the game is free. A null
`targetPrice` means no target is set.

The endpoint reads stored data without contacting CheapShark or other stores.
`currentPrice` and `isAvailable` are the stored listing values, not live checks.
Saved items remain visible if their seller is disabled or their listing is
unavailable. The response has no add status, discount, or regular-price fields.

## `POST /api/wishlist/items`

Requires a signed-in session. Fetch a token from `GET /api/auth/csrf` after
sign-in and send it as the header named in that response. Use same-origin
requests so the browser sends the session cookie, and send the POST with
`Content-Type: application/json`. The request never supplies an owner.
Send 1–10 selected offers in a single batch:

```json
{
  "items": [
    { "storeId": "steam", "productId": "620", "region": "PL", "targetPrice": 30.00 },
    { "storeId": "gog", "productId": "2093619782", "region": "ES" },
    { "storeId": "cheapshark:2", "dealId": "example%3D", "region": "US", "targetPrice": 15.00 }
  ]
}
```

Copy the result's `storeId` (not the raw `storeID`) and `region`. Send exactly
one identifier, depending on the seller:

| Seller | Identifier | Market |
| --- | --- | --- |
| Steam or GOG | `productId` as a decimal string, matching the selected edition | A country listed in that store's `markets` |
| CheapShark seller | `dealID` sent as `dealId`, unchanged and without re-encoding | US only |

`targetPrice` is an optional JSON number (omitted or null for no target) in
the listing's currency, from 0 to 99999999.99 with at most two decimal places.
The backend fetches current offers before opening the write transaction.
Browser-supplied prices, currencies, links and metadata are not authoritative.
Direct-only adds do not consult CheapShark.

The batch is atomic. The first add creates or updates the seller product and its
regional listing, then saves that listing for the user. Repeating a listing with the
same target coalesces it, even if several deal IDs resolve to it. Different sellers
remain separate, even when their product IDs match. The same product in two
countries creates separate listings. Users watching the same listing share
its price and history, but each has an independent target.

The response has one result per distinct listing in first-seen order. A successful
response contains only the items from that request, not the full wishlist.
For example, sending just the CheapShark entry above could return:

```json
{
  "items": [
    {
      "status": "added",
      "storeId": "cheapshark:2",
      "productId": "12345",
      "title": "Example Game",
      "region": "US",
      "currency": "USD",
      "url": "https://www.cheapshark.com/redirect?dealID=example%3D",
      "currentPrice": 12.99,
      "targetPrice": 15.00,
      "addedAt": "2026-12-13T19:00:00Z"
    }
  ]
}
```

Returns `201` if any item has `status: "added"` or `200` if all items have
`status: "alreadyPresent"`. Match saved CheapShark listings by
`(storeId, productId, region)`, where `productId` is the search result's
`gameID`. Neither `gameID` alone nor `dealID` alone is the saved listing key.
Retries preserve the original `addedAt` and target, but can refresh the
confirmed offer price. Price history records the first observation and changes,
not unchanged observations. A fresh confirmation sets the next check to the
observation time plus `sowon.pricing.refresh-interval` (default `PT12H`), including
when the first watcher returns. This schedules no background requests by itself.

Invalid input or an ineligible or mismatched seller returns `400`. A request
with a valid CSRF token but no signed-in session returns `401`; a missing or
invalid CSRF token returns `403`. Unknown deals and direct products without
a confirmed quote in that market return `404`. A currency mismatch with a
stored listing or conflicting targets on the same listing (including existing items)
return `409` without changing any row in the batch. When present, `itemIndex`
is a zero-based index into that request's `items`, not into the response or the
full search results. Upstream failures use the same `502`, `503`, and `504`
responses as search. Honor `Retry-After` on a rate-limited `503`.

The client can limit selection to 10 or send multiple batches; only individual
requests are atomic. Don’t clear failed selections. Use `GET /api/wishlist/items`
to reload the full wishlist. Importing the browser-local wishlist is not supported.

## `PATCH /api/wishlist/items`

Edits one saved listing's target price. Send the exact `storeId`, `productId`,
and `region` from the saved item as query parameters, not a CheapShark
`dealId`. Use `URLSearchParams` to encode the values, including any punctuation
in the product ID. For example:

```text
/api/wishlist/items?storeId=cheapshark%3A2&productId=12345&region=US
```

Use the signed-in session cookie and the CSRF header from `GET /api/auth/csrf`.
Send `Content-Type: application/json` with `{ "targetPrice": 15.00 }` to set the
target, or `{ "targetPrice": null }` to clear it. The field is required: omitting
it does not clear the target. Send amounts as JSON numbers, not strings. An
amount is in the listing's currency, must be between 0 and 99999999.99
inclusive, and can have at most two decimal places.

Returns `200` with the updated item directly, using the same fields as an
element of `GET /api/wishlist/items`, and `Cache-Control: no-store`. This does
not add an item, change its `addedAt`, or refresh the stored price. Unavailable
listings and listings from disabled sellers can still be edited. The endpoint
does not contact CheapShark or other stores.

- `400`: missing or invalid listing key or request body.
- `401`: no signed-in session, when the CSRF token is valid.
- `403`: missing or invalid CSRF token.
- `404`: the listing is not saved by this account, even if another account has it.

## `DELETE /api/wishlist/items`

Removes one saved listing from the signed-in account. Send the exact
`storeId`, `productId`, and `region` as query parameters, encoded the same
way as for PATCH:

```text
/api/wishlist/items?storeId=cheapshark%3A2&productId=12345&region=US
```

Send the session cookie and the CSRF header from `GET /api/auth/csrf`. No
request body is needed. A valid key returns `204` with no body whether or not
the account had saved the listing, so a failed network response can be retried.
Missing or invalid keys return `400`. A signed-out request with a valid CSRF
token returns `401`; a missing or invalid token returns `403`.

Only the account's wishlist entry is removed. Other accounts' entries, the
game, listing, and price history are unchanged, even if no one is tracking the
listing afterward. Disabled sellers and unavailable listings can still be
removed. This endpoint does not call any store or pricing provider.

If adding and removing the same listing, wait for the first request before
sending the second when order matters. An add processed after a remove can save
the listing again.

## Password accounts

The store catalog and deal search remain public. Authenticated requests use a
server-side session and the `SESSION` cookie; there is no HTTP Basic prompt or
bearer token. Cookies are HttpOnly and SameSite=Lax. Use HTTPS (and Secure
cookies) in deployment. Sessions expire after 30 minutes of inactivity.

| Method and path | Request body | Result |
|---|---|---|
| `GET /api/auth/csrf` | — | `200` with `{ "headerName": "X-CSRF-TOKEN", "token": "…" }`. Keep the session cookie and send the token as the named header on POST, PATCH, and DELETE requests. |
| `POST /api/auth/register` | `{ "email": "…", "password": "…" }` | `202` with `{ "resendAfterSeconds": 60 }` on the first attempt. If allowed, stores a pending password hash and queues a confirmation email. Does not sign in. |
| `POST /api/auth/verification/resend` | `{ "email": "…" }` | `202` with `resendAfterSeconds`. If allowed, sends a new link for the latest unexpired signup without changing its password or invalidating earlier links. |
| `POST /api/auth/verify-email` | `{ "token": "…", "password": "…" }` | `201` with the account response below and a signed-in session. Use the password originally chosen at signup. Invalid, used, or expired links and incorrect passwords return `401`. |
| `POST /api/auth/login` | `{ "email": "…", "password": "…" }` | `200` with the account response below and a signed-in session; generic `401` if credentials do not match or no confirmed account exists. |
| `GET /api/auth/me` | — | `200` with the account response below or `401` if signed out. |
| `POST /api/auth/logout` | — | `204`, invalidates the current session and clears its cookie. Other sessions are unaffected. |
| `POST /api/auth/password-reset/request` | `{ "email": "…" }` | `202` with `resendAfterSeconds`, even when no email is sent. Call this same endpoint to resend. |
| `POST /api/auth/password-reset/confirm` | `{ "token": "…", "newPassword": "…" }` | `204` on success, without signing in. Invalid, used, or expired tokens return `401`. |

The account response is `{ "email": "…", "accountId": "123", "signInMethod": "password" }`.
The ID is a stable string for comparing accounts; authorization still uses
the session. The sign-in method is `password` or `google`.

Use JSON for POST bodies, except logout, which needs no body. Emails are
trimmed and compared case-insensitively. Passwords must be 8–64 characters and
are not trimmed. Invalid request bodies return `400`,
and missing or incorrect CSRF tokens return `403`. Fetch a fresh CSRF token
after a successful sign-in, email verification, or logout.

A confirmation email links to the configured page using a `#token=…`
fragment. Opening the link does not change anything. The client should read
the fragment, obtain a CSRF token, and submit the emailed token and the
password to the verification endpoint. This works from a different device
or browser. Links are usable for up to 24 hours from their signup attempt.
Confirming one attempt invalidates all pending links for that address.

Signup and verification resend share one mail limit per address. Password
recovery has its own limit on the same schedule: wait 1, 5, 15, and 60 minutes,
with a maximum of five link emails per flow in a rolling 24-hour window.
A separate per-client address limit also applies. Excessive login attempts
or token submissions return `429`.

The `resendAfterSeconds` value is the earliest this browser session can try
again for that address and flow. Use it for the countdown, not as confirmation
of eligibility or delivery. Unknown and ineligible addresses get the same
countdown behavior. Requesting too early returns the remaining time without
restarting it. A new browser may see a different countdown; the shared
per-address limit still applies.

Password reset emails go only to a confirmed password account or to the
address of an unexpired pending signup. A reset link is good for up to 30
minutes (or until its pending signup expires, if sooner), and opening it does
not change the account. Submit the token and a new 8–64 character password.
For a pending signup, this confirms the address and invalidates its signup
links. For an existing account, this replaces the password and revokes all
sessions and remaining reset links. Both cases send a password-change notice
and require a normal sign-in afterward.

### Local email delivery

By default the backend sends to an SMTP capture service such as Mailpit at
`localhost:1025`. For backend-only testing, copy the token after `#token=` in
the captured email and call the API directly; the confirmation and reset pages
are not part of this phase. Set `SOWON_AUTH_VERIFICATION_URL` and
`SOWON_AUTH_RECOVERY_URL` to the page URLs for those emails, and
`SOWON_AUTH_MAIL_FROM` to the sender address for your environment. For a Gmail
SMTP pilot, set `SPRING_MAIL_HOST=smtp.gmail.com`, `SPRING_MAIL_PORT=587`,
`SOWON_SMTP_AUTH=true`, and `SOWON_SMTP_STARTTLS=true`. Set both
`SPRING_MAIL_USERNAME` and `SOWON_AUTH_MAIL_FROM` to the Gmail address and
`SPRING_MAIL_PASSWORD` to its app password. Keep credentials out of source
control.

## Google sign-in

1. Navigate the browser to `GET /api/auth/oauth2/google`. The backend redirects
   to Google. Start and finish in the same browser so the callback can match the
   authorization request to its session. Don't call this endpoint with `fetch`.
2. Google returns the browser to Spring's `GET /api/auth/google/callback`. The
   backend handles the exchange, rotates the local session on success, and
   redirects to the SPA home page with `?googleSignIn=success`. A cancelled, invalid, or ineligible sign-in
   redirects to the same page with `?googleSignIn=failed`.
3. The SPA checks `GET /api/auth/me` as usual. Fetch a fresh token from
   `/api/auth/csrf` before the next POST. No Google codes or tokens are sent to
   the SPA.

The first successful sign-in creates an account for a verified Gmail or Google
Workspace address. A pending password signup does not reserve the address; its
links become unusable when the Google account is created. If a local account
already uses the address, sign in with that account's original method. Accounts
are never linked by email. Returning Google users are identified by their stable
Google subject, not their current Google email. Google-only accounts cannot
sign in with a password or use password reset to add one. Logout ends the local
session, not the Google session.

Create a Google OAuth client of type **Web application**, register
`http://localhost:8080/api/auth/google/callback` as an authorized redirect URI,
and set `SOWON_GOOGLE_CLIENT_ID` and `SOWON_GOOGLE_CLIENT_SECRET` on the backend.
The frontend always shows the sign-in link to signed-out users, but the Google
endpoints return `404` if the integration is not configured. For a
deployed backend, set `SOWON_GOOGLE_CALLBACK_URL` to its public HTTPS callback URL
and register that exact URL with Google. Set `SOWON_GOOGLE_RETURN_ORIGIN` to the
public frontend origin (default `http://localhost:5173`). For local development,
open Vite at `http://localhost:5173`, not `127.0.0.1`: the frontend navigation
and callback must use the same hostname for the session cookie. In deployment,
serve the SPA and proxy `/api/*` on the same HTTPS origin. Google sign-in does not
use SMTP or require the Gmail account used for password emails.

## `DELETE /api/users/me`

Permanently deletes the signed-in account. Send the session cookie and a current
CSRF header. No request body is needed. The SPA also sends
`X-Expected-Account` with the `accountId` shown in the confirmation dialog.
This optional header prevents a sign-in or account switch in another tab
from redirecting the deletion to a different account.

- `204`: deleted. The wishlist and outstanding account links are removed, and
  every local session for that account is revoked. Shared games, listings, and
  price history are kept.
- `401`: not signed in, or the account or credentials changed before deletion.
- `403` with `{ "code": "reauthentication_required" }`: the current session did
  not sign in within the last five minutes. Sign in again using the account's
  original method, fetch a fresh CSRF token, and retry. For Google this means
  completing a new Google sign-in flow, which can reuse an existing Google session.
- `403` without that code: the CSRF token is missing or invalid.
- `409` with `{ "code": "account_changed" }`: the expected account does not
  match the signed-in account. Nothing is deleted.
