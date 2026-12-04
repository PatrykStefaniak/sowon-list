-- Game wishlist app: initial schema (Flyway migration V1)
-- Flyway wraps each migration in a transaction, so no BEGIN/COMMIT here.

-- ---------------------------------------------------------------
-- users
-- ---------------------------------------------------------------
CREATE TABLE users (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email          TEXT        NOT NULL,
    password_hash  TEXT        NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Case-insensitive uniqueness: Foo@x.com and foo@x.com are the same account
CREATE UNIQUE INDEX users_email_lower_uq ON users (lower(email));

-- ---------------------------------------------------------------
-- games: cache of metadata (e.g. from IGDB), filled on demand
-- ---------------------------------------------------------------
CREATE TABLE games (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    igdb_id       BIGINT UNIQUE,              -- external id, NULL if added manually
    title         TEXT        NOT NULL,
    cover_url     TEXT,
    release_date  DATE,
    summary       TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX games_title_idx ON games (lower(title));

-- ---------------------------------------------------------------
-- stores
-- ---------------------------------------------------------------
CREATE TABLE stores (
    id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name      TEXT    NOT NULL UNIQUE,
    base_url  TEXT,
    has_api   BOOLEAN NOT NULL DEFAULT false   -- false = needs scraping
);

-- ---------------------------------------------------------------
-- wishlist_items: which user wants which game
-- ---------------------------------------------------------------
CREATE TABLE wishlist_items (
    user_id       BIGINT        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    game_id       BIGINT        NOT NULL REFERENCES games (id) ON DELETE CASCADE,
    target_price  NUMERIC(10,2) CHECK (target_price IS NULL OR target_price >= 0),
    added_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, game_id)             -- a user can't add the same game twice
);

-- "Who has this game wishlisted?" (used to decide what is worth tracking)
CREATE INDEX wishlist_items_game_idx ON wishlist_items (game_id);

-- ---------------------------------------------------------------
-- store_listings: "game X sold at store Y" (the junction table)
-- ---------------------------------------------------------------
CREATE TABLE store_listings (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    game_id           BIGINT        NOT NULL REFERENCES games (id)  ON DELETE CASCADE,
    store_id          BIGINT        NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
    store_product_id  TEXT          NOT NULL,  -- the store's own id (e.g. Steam app id)
    url               TEXT          NOT NULL,
    current_price     NUMERIC(10,2) CHECK (current_price IS NULL OR current_price >= 0),
    currency          CHAR(3)       NOT NULL DEFAULT 'EUR',
    is_available      BOOLEAN       NOT NULL DEFAULT true,
    last_checked_at   TIMESTAMPTZ,
    next_check_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    UNIQUE (store_id, store_product_id)
);

CREATE INDEX store_listings_game_idx ON store_listings (game_id);

-- Scheduler query: WHERE next_check_at <= now() ORDER BY next_check_at LIMIT n
CREATE INDEX store_listings_next_check_idx ON store_listings (next_check_at);

-- ---------------------------------------------------------------
-- price_history: append a row ONLY when the price changes
-- ---------------------------------------------------------------
CREATE TABLE price_history (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    listing_id   BIGINT        NOT NULL REFERENCES store_listings (id) ON DELETE CASCADE,
    price        NUMERIC(10,2) NOT NULL CHECK (price >= 0),
    currency     CHAR(3)       NOT NULL,
    recorded_at  TIMESTAMPTZ   NOT NULL DEFAULT now()
);

-- Fast "price chart for this listing" lookups
CREATE INDEX price_history_listing_time_idx ON price_history (listing_id, recorded_at DESC);

-- ---------------------------------------------------------------
-- Seed data
-- ---------------------------------------------------------------
INSERT INTO stores (name, base_url, has_api) VALUES
    ('Steam',      'https://store.steampowered.com', true),
    ('GOG',        'https://www.gog.com',            false),
    ('Epic Games', 'https://store.epicgames.com',    false);
