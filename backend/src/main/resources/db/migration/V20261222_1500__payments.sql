-- ADR-0029: card payments through a provider (LiqPay sandbox or the local fake one). FULLA never
-- sees or stores card data: only the payment's own ID (sent to the provider as order_id), its
-- status and the provider's transaction ID. payment_events makes callbacks idempotent: the same
-- event (provider transaction + reported status) is processed once, however often it arrives.

CREATE TABLE payments (
    id                  uuid         NOT NULL DEFAULT gen_random_uuid(),
    order_id            uuid         NOT NULL,
    provider            varchar(20)  NOT NULL,
    status              varchar(10)  NOT NULL DEFAULT 'pending',
    amount_uah          integer      NOT NULL,
    provider_payment_id varchar(100),
    created_at          timestamptz  NOT NULL DEFAULT now(),
    updated_at          timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT payments_pk PRIMARY KEY (id),
    CONSTRAINT payments_order_fk FOREIGN KEY (order_id) REFERENCES orders (id),
    CONSTRAINT payments_provider CHECK (provider IN ('liqpay', 'fake')),
    CONSTRAINT payments_status CHECK (status IN ('pending', 'paid', 'failed', 'refunded')),
    CONSTRAINT payments_amount CHECK (amount_uah > 0)
);

CREATE INDEX payments_order_idx ON payments (order_id);

CREATE TABLE payment_events (
    id          uuid         NOT NULL DEFAULT gen_random_uuid(),
    payment_id  uuid         NOT NULL,
    provider    varchar(20)  NOT NULL,
    event_key   varchar(200) NOT NULL,
    status      varchar(30)  NOT NULL,
    received_at timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT payment_events_pk PRIMARY KEY (id),
    CONSTRAINT payment_events_payment_fk FOREIGN KEY (payment_id) REFERENCES payments (id),
    CONSTRAINT payment_events_uk UNIQUE (provider, event_key)
);
