-- Game wishlist app: initial schema (Flyway migration V1)
-- Flyway wraps each migration in a transaction, so no BEGIN/COMMIT here.

-- ---------------------------------------------------------------
-- users
-- ---------------------------------------------------------------
CREATE TABLE users (
    id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email               TEXT        NOT NULL,
    password_hash       TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    email_verified_at   TIMESTAMPTZ,
    credential_version  BIGINT      NOT NULL DEFAULT 0,
    google_subject      TEXT        UNIQUE,
    CONSTRAINT users_has_credential CHECK (password_hash IS NOT NULL OR google_subject IS NOT NULL)
);

-- Case-insensitive uniqueness: Foo@x.com and foo@x.com are the same account
CREATE UNIQUE INDEX users_email_lower_uq ON users (lower(email));

-- ---------------------------------------------------------------
-- Password signup, verification, and recovery
-- ---------------------------------------------------------------
CREATE TABLE pending_signups (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX pending_signups_email_idx ON pending_signups (email, id DESC);
CREATE INDEX pending_signups_expiry_idx ON pending_signups (expires_at);

CREATE TABLE signup_verification_tokens (
    token_hash CHAR(64) PRIMARY KEY,
    signup_id BIGINT NOT NULL REFERENCES pending_signups (id) ON DELETE CASCADE
);
CREATE INDEX signup_verification_tokens_signup_idx ON signup_verification_tokens (signup_id);

CREATE TABLE password_reset_tokens (
    token_hash CHAR(64) PRIMARY KEY,
    user_id BIGINT REFERENCES users (id) ON DELETE CASCADE,
    signup_id BIGINT REFERENCES pending_signups (id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    CHECK (num_nonnulls(user_id, signup_id) = 1)
);
CREATE INDEX password_reset_tokens_user_idx ON password_reset_tokens (user_id);
CREATE INDEX password_reset_tokens_signup_idx ON password_reset_tokens (signup_id);
CREATE INDEX password_reset_tokens_expiry_idx ON password_reset_tokens (expires_at);

-- ---------------------------------------------------------------
-- Authentication and email rate limits
-- ---------------------------------------------------------------
CREATE TABLE auth_email_sends (
    email TEXT NOT NULL,
    purpose TEXT NOT NULL,
    sent_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX auth_email_sends_recipient_idx ON auth_email_sends (email, purpose, sent_at DESC);
CREATE INDEX auth_email_sends_expiry_idx ON auth_email_sends (sent_at);

-- Browser-local countdowns are independent of whether the address can receive email.
CREATE TABLE auth_email_flow_attempts (
    flow_hash CHAR(64) NOT NULL,
    email TEXT NOT NULL,
    purpose TEXT NOT NULL,
    attempted_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX auth_email_flow_attempts_lookup_idx
    ON auth_email_flow_attempts (flow_hash, email, purpose, attempted_at DESC);
CREATE INDEX auth_email_flow_attempts_expiry_idx ON auth_email_flow_attempts (attempted_at);

CREATE TABLE auth_request_limits (
    action TEXT NOT NULL,
    client_address TEXT NOT NULL,
    window_start TIMESTAMPTZ NOT NULL,
    requests INTEGER NOT NULL,
    PRIMARY KEY (action, client_address, window_start)
);
CREATE INDEX auth_request_limits_expiry_idx ON auth_request_limits (window_start);

-- ---------------------------------------------------------------
-- Spring Session JDBC's PostgreSQL schema, managed by Flyway.
-- ---------------------------------------------------------------
CREATE TABLE spring_session (
    primary_id CHAR(36) NOT NULL PRIMARY KEY,
    session_id CHAR(36) NOT NULL UNIQUE,
    creation_time BIGINT NOT NULL,
    last_access_time BIGINT NOT NULL,
    max_inactive_interval INT NOT NULL,
    expiry_time BIGINT NOT NULL,
    principal_name VARCHAR(100)
);
CREATE INDEX spring_session_expiry_idx ON spring_session (expiry_time);
CREATE INDEX spring_session_principal_idx ON spring_session (principal_name);

CREATE TABLE spring_session_attributes (
    session_primary_id CHAR(36) NOT NULL REFERENCES spring_session (primary_id) ON DELETE CASCADE,
    attribute_name VARCHAR(200) NOT NULL,
    attribute_bytes BYTEA NOT NULL,
    PRIMARY KEY (session_primary_id, attribute_name)
);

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
    slug      TEXT    NOT NULL UNIQUE,
    name      TEXT    NOT NULL UNIQUE,
    base_url  TEXT,
    has_api   BOOLEAN NOT NULL DEFAULT false   -- false = needs scraping
);

-- ---------------------------------------------------------------
-- wishlist_items: which user wants which game, and in which pricing market
-- ---------------------------------------------------------------
CREATE TABLE wishlist_items (
    user_id       BIGINT        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    game_id       BIGINT        NOT NULL REFERENCES games (id) ON DELETE CASCADE,
    region_code   TEXT          NOT NULL CHECK (region_code COLLATE "C" ~ '^[A-Z]{2}$'),
    target_price  NUMERIC(10,2) CHECK (target_price IS NULL OR target_price >= 0),
    added_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, game_id)             -- a user can't add the same game twice
);

-- Which markets have wishlist demand for this game?
CREATE INDEX wishlist_items_game_region_idx ON wishlist_items (game_id, region_code);

-- ---------------------------------------------------------------
-- store_listings: "game X sold at store Y in market Z"
-- ---------------------------------------------------------------
CREATE TABLE store_listings (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    game_id           BIGINT        NOT NULL REFERENCES games (id)  ON DELETE CASCADE,
    store_id          BIGINT        NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
    store_product_id  TEXT          NOT NULL,  -- the store's own id (e.g. Steam app id)
    region_code       TEXT          NOT NULL CHECK (region_code COLLATE "C" ~ '^[A-Z]{2}$'),
    url               TEXT          NOT NULL,
    current_price     NUMERIC(10,2) CHECK (current_price IS NULL OR current_price >= 0),
    currency          CHAR(3)       NOT NULL,
    is_available      BOOLEAN       NOT NULL DEFAULT true,
    last_checked_at   TIMESTAMPTZ,
    next_check_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    UNIQUE (store_id, store_product_id, region_code)
);

CREATE INDEX store_listings_game_region_idx ON store_listings (game_id, region_code);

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
INSERT INTO stores (slug, name, base_url, has_api) VALUES
    ('steam',      'Steam',      'https://store.steampowered.com', true),
    ('gog',        'GOG',        'https://www.gog.com',            false),
    ('epic-games', 'Epic Games', 'https://store.epicgames.com',    false);
