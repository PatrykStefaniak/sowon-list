# SowonList backend

These instructions apply to this backend module. Keep backend-only tasks here; do not change the sibling frontend or shared infrastructure unless the task calls for it.

## Project layout and conventions

- [pom.xml](pom.xml) defines Java 25, Spring Boot, Spring MVC, Spring Data JPA, and Flyway. Use the checked-in Maven wrapper rather than changing tool or dependency versions to work around local setup.
- Put backend features under [`com.patryk.sowon_list`](src/main/java/com/patryk/sowon_list), grouped by feature like [`store`](src/main/java/com/patryk/sowon_list/store). Use constructor injection and explicit response DTOs rather than serializing JPA entities. Add a service when there is business logic to own, not just to forward a repository call.
- [`GET /api/stores`](src/main/java/com/patryk/sowon_list/store/StoreController.java) reads the PostgreSQL store catalog. It returns `id` (the stable SowonList slug), `name`, and `baseUrl` in name order, or `[]` for an empty catalog. The initial catalog is Epic Games, GOG, and Steam. Keep numeric primary keys and `has_api` internal; these slugs are not CheapShark IDs. Do not fetch an upstream catalog or translate a database failure into an empty result.

## Schema and regional pricing

- Flyway owns the schema in [`db/migration`](src/main/resources/db/migration). [application.properties](src/main/resources/application.properties) keeps Hibernate in `validate` mode with Open Session in View disabled. Use a new versioned migration for changes to a schema that has already been applied; do not edit the applied migration or reset a local volume to bypass a checksum mismatch.
- [The initial schema](src/main/resources/db/migration/V1__init.sql) requires an explicit `region_code` on both wishlist items and store listings. It represents the pricing country or territory using an uppercase two-letter code such as `ES` or `PL`. The database checks the format, not whether the market is supported. Preserve the region saved on the wishlist item unless explicitly changed; do not infer it from currency, IP address, or browser locale.
- A user has one wishlist item per game. A store product has one listing per `(store_id, store_product_id, region_code)`. Match wishlist items to listings on **both** `game_id` and `region_code`, with no fallback to another market. Currency is explicit and independent of region. Price history is keyed by listing ID, which keeps histories separate by market.
- The schema supports regional tracking; live retailer price collection, scheduling, and wishlist write APIs are not implemented yet.

## Local verification

The root [Compose file](../docker-compose.yml) runs PostgreSQL 16 as service `db`. Backend code can be edited without Docker, but integration tests need PostgreSQL at `localhost:5432` by default. From the repository root, start the database if it is not already running:

```sh
docker compose up -d db
```

From this module, run `.\mvnw.cmd test` on Windows or `./mvnw test` on macOS/Linux. You can also run [SowonListApplicationTests.java](src/test/java/com/patryk/sowon_list/SowonListApplicationTests.java) with the VS Code Java test runner. The tests start their own Spring context; no separate backend or frontend process is needed.

Use a local development or test database for integration checks. Keep fixtures rollback-safe and use real PostgreSQL to verify Flyway migrations, database constraints, and regional queries.
