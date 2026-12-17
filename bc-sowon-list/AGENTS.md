# SowonList backend

These instructions apply to this backend module. Keep backend-only tasks here; do not change the sibling frontend or shared infrastructure unless the task calls for it.

## Project layout and conventions

- [pom.xml](pom.xml) defines Java 25, Spring Boot, Spring MVC, Spring Data JPA, and Flyway. Use the checked-in Maven wrapper rather than changing tool or dependency versions to work around local setup.
- Put backend features under [`com.patryk.sowon_list`](src/main/java/com/patryk/sowon_list), grouped by feature like [`store`](src/main/java/com/patryk/sowon_list/store). Use constructor injection and explicit response DTOs rather than serializing JPA entities. Add a service when there is business logic to own, not just to forward a repository call.
- The [backend API contract](API.md) defines the grouped store catalog and region-aware deal search. Keep numeric database primary keys and `has_api` internal. Do not translate a database failure into an empty catalog or use CheapShark as a substitute for regional prices.

## Schema and regional pricing

- Flyway owns the schema in [`db/migration`](src/main/resources/db/migration). [application.properties](src/main/resources/application.properties) keeps Hibernate in `validate` mode with Open Session in View disabled. Use a new versioned migration for changes to a schema that has already been applied; do not edit the applied migration or reset a local volume to bypass a checksum mismatch.
- [The initial schema](src/main/resources/db/migration/V1__init.sql) stores a game's seller-specific metadata once per `(store_id, store_product_id)`. A product has one listing per explicit market, in uppercase two-letter form such as `ES` or `PL`. Currency is explicit and independent of region. Do not infer the market from currency, IP address, or browser locale.
- A user has one wishlist item per listing. The same product in different markets, or offers from different sellers, may be saved separately. Price history is keyed by listing ID. Do not delete the listing, product, or its price history when an item is removed.
- Use enabled CheapShark store rows and the provider's active catalog to determine eligible US-only sellers. Use the actual seller ID, not where the game can be redeemed. Do not use CheapShark prices as a fallback for other markets.
- Steam and GOG adapters are off by default. When enabled, verify direct wishlist adds by product ID and country. Resolve offers before opening the atomic write transaction; recheck account and store eligibility under lock.
- [Background refresh](API.md#background-price-refresh) is independently opt-in. Claim only due, watched listings. Keep direct stores separate from optional CheapShark US/USD batches (group by game ID, match by seller). Recheck demand before provider calls and writes, keep network I/O outside transactions, and never treat an omitted quote as a zero price or a delisting.
- Keep [pricing reports](API.md#pricing-monitoring-and-rollout) aggregate-only. Do not add account, query, URL or product labels. Keep real storefront checks in opt-in `*LiveIT` tests, not the regular Maven suite.

## Local verification

The root [Compose file](../docker-compose.yml) runs PostgreSQL 16 as service `db`. Backend code can be edited without Docker, but integration tests need PostgreSQL at `localhost:5432` by default. From the repository root, start the database if it is not already running:

```sh
docker compose up -d db
```

From this module, run `.\mvnw.cmd test` on Windows or `./mvnw test` on macOS/Linux. You can also run [SowonListApplicationTests.java](src/test/java/com/patryk/sowon_list/SowonListApplicationTests.java) with the VS Code Java test runner. The tests start their own Spring context; no separate backend or frontend process is needed.

Use a local development or test database for integration checks. Keep fixtures rollback-safe and use real PostgreSQL to verify Flyway migrations, database constraints, and regional queries.
