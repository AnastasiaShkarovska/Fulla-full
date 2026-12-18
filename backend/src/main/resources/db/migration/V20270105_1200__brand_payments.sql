-- ADR-0033: the money of each brand order goes to that brand's own LiqPay.

-- 1. A brand's payment settings. The private key is stored only encrypted (AES-GCM, key from
--    FULLA_SECRETS_KEY, payments.KeyCipher); the API returns a mask, never the key.
CREATE TABLE brand_payment_settings (
    brand_id              uuid         NOT NULL,
    provider              varchar(20)  NOT NULL DEFAULT 'liqpay',
    public_key            varchar(100),
    private_key_encrypted varchar(500),
    sandbox               boolean      NOT NULL DEFAULT true,
    cod_enabled           boolean      NOT NULL DEFAULT false,
    verified_at           timestamptz,
    verify_failed_at      timestamptz,
    updated_at            timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT brand_payment_settings_pk PRIMARY KEY (brand_id),
    CONSTRAINT brand_payment_settings_brand_fk FOREIGN KEY (brand_id) REFERENCES brand_accounts (id),
    CONSTRAINT brand_payment_settings_provider CHECK (provider IN ('liqpay')),
    CONSTRAINT brand_payment_settings_keys_together CHECK ((public_key IS NULL) = (private_key_encrypted IS NULL)),
    CONSTRAINT brand_payment_settings_verified_has_keys CHECK (verified_at IS NULL OR public_key IS NOT NULL),
    CONSTRAINT brand_payment_settings_one_result CHECK (verified_at IS NULL OR verify_failed_at IS NULL)
);

-- 2. Payment state per brand order (it was per order in ADR-0029). orders.payment_status stays
--    as the summary of its brand orders (OrderService keeps it in step); orders.reserved_until and
--    orders.stock_released_at are no longer written for new orders.
ALTER TABLE brand_orders
    ADD COLUMN payment_status    varchar(10),
    ADD COLUMN amount_uah        integer,
    ADD COLUMN reserved_until    timestamptz,
    ADD COLUMN stock_released_at timestamptz;
-- Orders of ADR-0029: every part takes the order's state; the amount is the part's subtotal.
UPDATE brand_orders bo
SET payment_status = o.payment_status, amount_uah = bo.subtotal_uah,
    reserved_until = o.reserved_until, stock_released_at = o.stock_released_at
FROM orders o WHERE o.id = bo.order_id;
ALTER TABLE brand_orders
    ALTER COLUMN payment_status SET NOT NULL,
    ALTER COLUMN amount_uah SET NOT NULL,
    ADD CONSTRAINT brand_orders_payment_status
        CHECK (payment_status IN ('pending', 'paid', 'failed', 'refunded', 'cod')),
    ADD CONSTRAINT brand_orders_amount CHECK (amount_uah > 0);
CREATE INDEX brand_orders_reservation_idx ON brand_orders (reserved_until)
    WHERE payment_status = 'pending' AND stock_released_at IS NULL;

-- 3. A payment belongs to one brand order and is signed with that brand's keys. NULL only for
--    payments made under ADR-0029 (one payment for a whole order).
ALTER TABLE payments
    ADD COLUMN brand_order_id uuid,
    ADD COLUMN brand_id       uuid,
    ADD CONSTRAINT payments_brand_order_fk FOREIGN KEY (brand_order_id) REFERENCES brand_orders (id),
    ADD CONSTRAINT payments_brand_fk FOREIGN KEY (brand_id) REFERENCES brand_accounts (id),
    ADD CONSTRAINT payments_brand_together CHECK ((brand_order_id IS NULL) = (brand_id IS NULL));
CREATE INDEX payments_brand_order_idx ON payments (brand_order_id) WHERE brand_order_id IS NOT NULL;

-- 4. «Статистика» of the brand cabinet: per brand and month (Kyiv), computed, nothing to keep
--    in step. Orders = parts the brand sees (paid, COD, refunded); paid = card paid or COD
--    delivered; paid_uah = what reached the brand; clicks and likes from FULLA.
CREATE VIEW brand_sales_stats AS
WITH sales AS (
    SELECT bo.brand_id,
           date_trunc('month', bo.created_at AT TIME ZONE 'Europe/Kyiv')::date AS month,
           count(*) FILTER (WHERE bo.payment_status IN ('paid', 'cod', 'refunded')) AS orders,
           count(*) FILTER (WHERE bo.payment_status = 'paid'
               OR (bo.payment_status = 'cod' AND bo.status = 'delivered')) AS paid,
           count(*) FILTER (WHERE bo.status = 'delivered'
               AND bo.payment_status IN ('paid', 'cod')) AS delivered,
           COALESCE(sum(bo.amount_uah) FILTER (WHERE bo.payment_status = 'paid'
               OR (bo.payment_status = 'cod' AND bo.status = 'delivered')), 0) AS paid_uah
    FROM brand_orders bo
    GROUP BY 1, 2
),
clicks AS (
    SELECT bp.brand_id, date_trunc('month', bc.day)::date AS month, sum(bc.clicks) AS clicks
    FROM brand_clicks bc
    JOIN brand_profiles bp ON bp.name = bc.brand_key
    GROUP BY 1, 2
),
likes AS (
    SELECT p.brand_id, date_trunc('month', pl.hour AT TIME ZONE 'Europe/Kyiv')::date AS month,
           sum(pl.likes) AS likes
    FROM product_likes pl
    JOIN products p ON p.id = pl.product_id
    WHERE p.brand_id IS NOT NULL
    GROUP BY 1, 2
),
keys AS (
    SELECT brand_id, month FROM sales
    UNION SELECT brand_id, month FROM clicks
    UNION SELECT brand_id, month FROM likes
)
SELECT k.brand_id,
       k.month,
       COALESCE(s.orders, 0)::integer    AS orders,
       COALESCE(s.paid, 0)::integer      AS paid,
       COALESCE(s.delivered, 0)::integer AS delivered,
       COALESCE(s.paid_uah, 0)::bigint   AS paid_uah,
       COALESCE(c.clicks, 0)::bigint     AS clicks,
       COALESCE(l.likes, 0)::bigint      AS likes
FROM keys k
LEFT JOIN sales s ON s.brand_id = k.brand_id AND s.month = k.month
LEFT JOIN clicks c ON c.brand_id = k.brand_id AND c.month = k.month
LEFT JOIN likes l ON l.brand_id = k.brand_id AND l.month = k.month;
