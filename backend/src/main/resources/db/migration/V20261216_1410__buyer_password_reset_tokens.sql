-- Password reset links of buyers (ADR-0026). Only the SHA-256 hash of the token is stored (hex,
-- 64 characters): the token itself exists only in the link. A link lives 30 minutes and works
-- once; rows are never deleted (no DELETE on business tables), a used or replaced link gets
-- used_at.
CREATE TABLE buyer_password_reset_tokens (
    id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    buyer_id    uuid        NOT NULL REFERENCES buyer_accounts (id),
    token_hash  varchar(64) NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    expires_at  timestamptz NOT NULL,
    used_at     timestamptz NULL,
    CONSTRAINT buyer_password_reset_tokens_hash_uk UNIQUE (token_hash),
    CONSTRAINT buyer_password_reset_tokens_hash_ck CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT buyer_password_reset_tokens_expiry_ck CHECK (expires_at > created_at)
);

-- "End the other open links of this buyer" when a new one is asked for or a password is reset.
CREATE INDEX buyer_password_reset_tokens_buyer_idx ON buyer_password_reset_tokens (buyer_id)
    WHERE used_at IS NULL;
