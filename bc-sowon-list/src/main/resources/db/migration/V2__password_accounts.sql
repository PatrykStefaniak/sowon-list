ALTER TABLE users ADD COLUMN email_verified_at TIMESTAMPTZ;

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

CREATE TABLE auth_email_sends (
    email TEXT NOT NULL,
    purpose TEXT NOT NULL,
    sent_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX auth_email_sends_recipient_idx ON auth_email_sends (email, purpose, sent_at DESC);
CREATE INDEX auth_email_sends_expiry_idx ON auth_email_sends (sent_at);

CREATE TABLE auth_request_limits (
    action TEXT NOT NULL,
    client_address TEXT NOT NULL,
    window_start TIMESTAMPTZ NOT NULL,
    requests INTEGER NOT NULL,
    PRIMARY KEY (action, client_address, window_start)
);
CREATE INDEX auth_request_limits_expiry_idx ON auth_request_limits (window_start);

-- Spring Session JDBC's PostgreSQL schema, managed by Flyway.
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
