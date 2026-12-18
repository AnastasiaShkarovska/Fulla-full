-- ADR-0034: returns and exchanges of delivered brand orders, refunds through the brand's own
-- LiqPay, and the FULLA administrator who decides disputes. Values are lower case in the DB and
-- UPPER_CASE in JSON. No triggers, no DELETE: every state change is a conditional UPDATE plus a
-- row of return_status_history, written by returns.ReturnService in one transaction.

-- 1. The FULLA administrator (a third account type next to brands and buyers). Created only from
--    the terminal (npm run admin:create); there is no registration endpoint.
CREATE TABLE admin_accounts (
    id            uuid         NOT NULL DEFAULT gen_random_uuid(),
    email         varchar(254) NOT NULL,
    password_hash varchar(100) NOT NULL,
    created_at    timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT admin_accounts_pk PRIMARY KEY (id),
    CONSTRAINT admin_accounts_email_uk UNIQUE (email),
    CONSTRAINT admin_accounts_email_lower CHECK (email = lower(email))
);

-- 2. Who pays the return shipping, the brand's choice (no row = 'brand_if_defect'), and where the
--    buyer sends the item back: a Nova Poshta branch and its recipient (all four or none). The
--    buyer sees the address once the brand approved the request.
CREATE TABLE brand_return_settings (
    brand_id              uuid         NOT NULL,
    return_shipping_payer varchar(20)  NOT NULL,
    return_recipient      varchar(100),
    return_phone          varchar(13),
    return_city           varchar(200),
    return_warehouse      varchar(300),
    updated_at            timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT brand_return_settings_pk PRIMARY KEY (brand_id),
    CONSTRAINT brand_return_settings_brand_fk FOREIGN KEY (brand_id) REFERENCES brand_accounts (id),
    CONSTRAINT brand_return_settings_payer CHECK (return_shipping_payer IN ('buyer', 'brand', 'brand_if_defect')),
    CONSTRAINT brand_return_settings_address_together CHECK (
        (return_recipient IS NULL) = (return_phone IS NULL)
        AND (return_recipient IS NULL) = (return_city IS NULL)
        AND (return_recipient IS NULL) = (return_warehouse IS NULL)),
    CONSTRAINT brand_return_settings_phone CHECK (return_phone IS NULL OR return_phone ~ '^\+380[0-9]{9}$')
);

-- 3. A buyer's request about one delivered brand order. brand_id and buyer_id are copies of the
--    order's, so every list filters on its own column (INV-07).
CREATE TABLE return_requests (
    id                uuid         NOT NULL DEFAULT gen_random_uuid(),
    brand_order_id    uuid         NOT NULL,
    order_id          uuid         NOT NULL,
    buyer_id          uuid         NOT NULL,
    brand_id          uuid         NOT NULL,
    type              varchar(10)  NOT NULL,
    reason            varchar(20)  NOT NULL,
    comment           varchar(500),
    status            varchar(20)  NOT NULL DEFAULT 'requested',
    shipping_payer    varchar(10)  NOT NULL,
    payment_method    varchar(10)  NOT NULL,
    refund_amount_uah integer      NOT NULL,
    reject_reason     varchar(500),
    dispute_comment   varchar(500),
    admin_comment     varchar(500),
    back_ttn          varchar(14),
    exchange_ttn      varchar(14),
    created_at        timestamptz  NOT NULL DEFAULT now(),
    updated_at        timestamptz  NOT NULL DEFAULT now(),
    status_changed_at timestamptz  NOT NULL DEFAULT now(),
    refunded_at       timestamptz,
    exchange_shipped_at timestamptz,
    CONSTRAINT return_requests_pk PRIMARY KEY (id),
    CONSTRAINT return_requests_brand_order_fk FOREIGN KEY (brand_order_id) REFERENCES brand_orders (id),
    CONSTRAINT return_requests_order_fk FOREIGN KEY (order_id) REFERENCES orders (id),
    CONSTRAINT return_requests_buyer_fk FOREIGN KEY (buyer_id) REFERENCES buyer_accounts (id),
    CONSTRAINT return_requests_brand_fk FOREIGN KEY (brand_id) REFERENCES brand_accounts (id),
    CONSTRAINT return_requests_type CHECK (type IN ('return', 'exchange')),
    CONSTRAINT return_requests_reason CHECK (reason IN ('wrong_size', 'disliked', 'defect', 'wrong_item', 'other')),
    CONSTRAINT return_requests_status CHECK (status IN ('requested', 'approved', 'rejected', 'dispute', 'cancelled',
        'shipped_back', 'received', 'refund_failed', 'refunded', 'exchange_shipped', 'closed')),
    CONSTRAINT return_requests_payer CHECK (shipping_payer IN ('buyer', 'brand')),
    CONSTRAINT return_requests_payment_method CHECK (payment_method IN ('card', 'cod')),
    CONSTRAINT return_requests_refund_amount CHECK (refund_amount_uah >= 0),
    CONSTRAINT return_requests_back_ttn CHECK (back_ttn IS NULL OR back_ttn ~ '^[0-9]{14}$'),
    CONSTRAINT return_requests_exchange_ttn CHECK (exchange_ttn IS NULL OR exchange_ttn ~ '^[0-9]{14}$'),
    CONSTRAINT return_requests_rejected_has_reason CHECK (status <> 'rejected' OR reject_reason IS NOT NULL),
    CONSTRAINT return_requests_shipped_has_ttn
        CHECK (status NOT IN ('shipped_back', 'received', 'refund_failed', 'refunded', 'exchange_shipped')
            OR back_ttn IS NOT NULL),
    CONSTRAINT return_requests_exchange_has_ttn CHECK (status <> 'exchange_shipped' OR exchange_ttn IS NOT NULL),
    CONSTRAINT return_requests_refund_only_return CHECK (type = 'return'
        OR status NOT IN ('refund_failed', 'refunded')),
    CONSTRAINT return_requests_exchange_only_exchange CHECK (type = 'exchange' OR status <> 'exchange_shipped')
);

CREATE INDEX return_requests_buyer_idx ON return_requests (buyer_id, created_at DESC);
CREATE INDEX return_requests_brand_idx ON return_requests (brand_id, created_at DESC);
CREATE INDEX return_requests_brand_order_idx ON return_requests (brand_order_id);
-- The scheduled job: requests waiting for the brand, and finished ones waiting to be closed.
CREATE INDEX return_requests_waiting_idx ON return_requests (status, status_changed_at)
    WHERE status IN ('requested', 'rejected', 'refunded', 'exchange_shipped');

-- 4. The lines of a request: which bought line, how many, and for an exchange the new variant.
--    unit_price_uah is a copy of the order line's price.
CREATE TABLE return_items (
    id                  uuid    NOT NULL DEFAULT gen_random_uuid(),
    return_id           uuid    NOT NULL,
    order_item_id       uuid    NOT NULL,
    quantity            integer NOT NULL,
    unit_price_uah      integer NOT NULL,
    exchange_variant_id uuid,
    CONSTRAINT return_items_pk PRIMARY KEY (id),
    CONSTRAINT return_items_return_fk FOREIGN KEY (return_id) REFERENCES return_requests (id),
    CONSTRAINT return_items_order_item_fk FOREIGN KEY (order_item_id) REFERENCES order_items (id),
    CONSTRAINT return_items_variant_fk FOREIGN KEY (exchange_variant_id) REFERENCES product_variants (id),
    CONSTRAINT return_items_one_per_line UNIQUE (return_id, order_item_id),
    CONSTRAINT return_items_quantity CHECK (quantity BETWEEN 1 AND 99),
    CONSTRAINT return_items_price CHECK (unit_price_uah > 0)
);

CREATE INDEX return_items_order_item_idx ON return_items (order_item_id);

-- 5. Up to 3 photos per request, stored in images as private (never served by /api/images).
ALTER TABLE images ADD COLUMN private boolean NOT NULL DEFAULT false;

CREATE TABLE return_photos (
    return_id uuid    NOT NULL,
    image_id  uuid    NOT NULL,
    position  integer NOT NULL,
    CONSTRAINT return_photos_pk PRIMARY KEY (return_id, image_id),
    CONSTRAINT return_photos_return_fk FOREIGN KEY (return_id) REFERENCES return_requests (id),
    CONSTRAINT return_photos_image_fk FOREIGN KEY (image_id) REFERENCES images (id),
    CONSTRAINT return_photos_position CHECK (position BETWEEN 0 AND 2),
    CONSTRAINT return_photos_position_uk UNIQUE (return_id, position)
);

-- 6. Every state change: who (buyer, brand, admin or the scheduled job), when, from what to what.
CREATE TABLE return_status_history (
    id          uuid         NOT NULL DEFAULT gen_random_uuid(),
    return_id   uuid         NOT NULL,
    from_status varchar(20),
    to_status   varchar(20)  NOT NULL,
    actor_type  varchar(10)  NOT NULL,
    actor_id    uuid,
    note        varchar(500),
    created_at  timestamptz  NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT return_status_history_pk PRIMARY KEY (id),
    CONSTRAINT return_status_history_return_fk FOREIGN KEY (return_id) REFERENCES return_requests (id),
    CONSTRAINT return_status_history_actor CHECK (actor_type IN ('buyer', 'brand', 'admin', 'system')),
    CONSTRAINT return_status_history_actor_id CHECK ((actor_type = 'system') = (actor_id IS NULL))
);

CREATE INDEX return_status_history_return_idx ON return_status_history (return_id, created_at);

-- 7. Every refund attempt through the brand's LiqPay and what LiqPay answered (never a key).
CREATE TABLE return_refunds (
    id         uuid          NOT NULL DEFAULT gen_random_uuid(),
    return_id  uuid          NOT NULL,
    payment_id uuid,
    amount_uah integer       NOT NULL,
    result     varchar(10)   NOT NULL,
    response   varchar(4000),
    created_at timestamptz   NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT return_refunds_pk PRIMARY KEY (id),
    CONSTRAINT return_refunds_return_fk FOREIGN KEY (return_id) REFERENCES return_requests (id),
    CONSTRAINT return_refunds_payment_fk FOREIGN KEY (payment_id) REFERENCES payments (id),
    CONSTRAINT return_refunds_result CHECK (result IN ('success', 'failed', 'unknown')),
    CONSTRAINT return_refunds_amount CHECK (amount_uah >= 0)
);

CREATE INDEX return_refunds_return_idx ON return_refunds (return_id, created_at);

-- 8. How much of a card payment went back through returns (a LiqPay 'reversed' callback for such
--    a payment no longer marks the whole brand order refunded).
ALTER TABLE payments
    ADD COLUMN refunded_uah integer NOT NULL DEFAULT 0,
    ADD CONSTRAINT payments_refunded CHECK (refunded_uah BETWEEN 0 AND amount_uah);
