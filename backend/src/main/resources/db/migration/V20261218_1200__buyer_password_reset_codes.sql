-- Buyer password reset by a 6-digit code (DEMO: no email is sent, the code comes back in the
-- answer of POST /api/buyer/password-reset/request; api.md §2.3). Replaces the reset links of
-- V20261216_1410: those lived 30 minutes, so nothing of value is lost with their table.
-- Only the BCrypt hash of the code is stored. A code lives 15 minutes, works once and dies after
-- 5 wrong tries; a new request ends the open code. Rows are never deleted: a used or replaced code
-- gets used_at.
DROP TABLE buyer_password_reset_tokens;

CREATE TABLE buyer_password_reset_codes (
    id               uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    buyer_id         uuid         NOT NULL REFERENCES buyer_accounts (id),
    code_hash        varchar(100) NOT NULL,
    failed_attempts  integer      NOT NULL DEFAULT 0,
    created_at       timestamptz  NOT NULL DEFAULT now(),
    expires_at       timestamptz  NOT NULL,
    used_at          timestamptz  NULL,
    CONSTRAINT buyer_password_reset_codes_attempts_ck CHECK (failed_attempts BETWEEN 0 AND 5),
    CONSTRAINT buyer_password_reset_codes_expiry_ck CHECK (expires_at > created_at)
);

-- "The open code of this buyer" (confirm) and "end it" (a new request, a successful reset).
CREATE INDEX buyer_password_reset_codes_buyer_idx ON buyer_password_reset_codes (buyer_id)
    WHERE used_at IS NULL;
