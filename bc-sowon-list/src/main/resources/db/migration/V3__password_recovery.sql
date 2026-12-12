ALTER TABLE users ADD COLUMN credential_version BIGINT NOT NULL DEFAULT 0;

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
