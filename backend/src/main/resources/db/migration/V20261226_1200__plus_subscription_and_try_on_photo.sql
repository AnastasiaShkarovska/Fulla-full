-- FULLA+ (ADR-0030): a registered buyer's subscription and their private photo for the virtual
-- try-on. No payment yet: every subscription is a demo one (demo = true). At most one row per
-- buyer in each table (the buyer is the key).

-- Cancelling keeps the row (status 'canceled'); subscribing again makes it active again.
CREATE TABLE buyer_subscriptions (
    buyer_id    uuid        NOT NULL,
    plan        varchar(20) NOT NULL DEFAULT 'plus',
    status      varchar(20) NOT NULL,
    demo        boolean     NOT NULL DEFAULT true,
    started_at  timestamptz NOT NULL DEFAULT now(),
    canceled_at timestamptz,
    updated_at  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT buyer_subscriptions_pk PRIMARY KEY (buyer_id),
    CONSTRAINT buyer_subscriptions_buyer_fk FOREIGN KEY (buyer_id) REFERENCES buyer_accounts (id),
    CONSTRAINT buyer_subscriptions_plan CHECK (plan IN ('plus')),
    CONSTRAINT buyer_subscriptions_status CHECK (status IN ('active', 'canceled')),
    CONSTRAINT buyer_subscriptions_canceled_at
        CHECK ((status = 'canceled') = (canceled_at IS NOT NULL))
);

-- One full-length photo per buyer. Private: served only to its owner (GET /api/me/try-on-photo),
-- never through the public /api/images. Deleted for real when the buyer deletes it (ADR-0030:
-- the one business table rows are deleted from). The consent is kept as the exact text shown.
CREATE TABLE buyer_try_on_photos (
    buyer_id     uuid         NOT NULL,
    content_type varchar(20)  NOT NULL,
    size_bytes   integer      NOT NULL,
    bytes        bytea        NOT NULL,
    consent_text varchar(500) NOT NULL,
    consented_at timestamptz  NOT NULL,
    uploaded_at  timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT buyer_try_on_photos_pk PRIMARY KEY (buyer_id),
    CONSTRAINT buyer_try_on_photos_buyer_fk FOREIGN KEY (buyer_id) REFERENCES buyer_accounts (id),
    CONSTRAINT buyer_try_on_photos_type CHECK (content_type IN ('image/png', 'image/jpeg', 'image/webp')),
    CONSTRAINT buyer_try_on_photos_size CHECK (size_bytes BETWEEN 1 AND 5242880),
    CONSTRAINT buyer_try_on_photos_size_matches CHECK (octet_length(bytes) = size_bytes)
);
