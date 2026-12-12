-- «Знижки й акції». Every discount is computed by the server when the order is placed
-- (orders.OrderService, orders.Discounts): the brand's sale price → «Щасливий свайп» → a promo
-- code → FULLA+ → bonuses; each step rounds down to a whole hryvnia, nothing goes below 1 UAH.

-- 1. A brand's sale on a card: old_price_uah (the price before the sale, already there since the
--    CSV import) and its optional end. After sale_ends_at the old price is the price again
--    (products.Sale): nothing is rewritten when a sale ends.
ALTER TABLE products ADD COLUMN sale_ends_at timestamptz;
UPDATE products SET old_price_uah = NULL WHERE old_price_uah IS NOT NULL AND old_price_uah <= price_uah;
ALTER TABLE products
    ADD CONSTRAINT products_old_price_above CHECK (old_price_uah IS NULL OR old_price_uah > price_uah),
    ADD CONSTRAINT products_sale_end_needs_old_price CHECK (sale_ends_at IS NULL OR old_price_uah IS NOT NULL);

-- 2. «Вподобане подешевшало»: the price when the buyer liked the card; the saved ones get today's.
ALTER TABLE favorites ADD COLUMN price_at_like integer;
UPDATE favorites f SET price_at_like = p.price_uah FROM products p WHERE p.id = f.product_id;

-- 3. Promo codes. A code is stored in upper case; exactly one of percent / amount_uah.
CREATE TABLE promo_codes (
    id               uuid         NOT NULL DEFAULT gen_random_uuid(),
    code             varchar(32)  NOT NULL,
    percent          integer,
    amount_uah       integer,
    min_order_uah    integer      NOT NULL DEFAULT 0,
    first_order_only boolean      NOT NULL DEFAULT false,
    starts_at        timestamptz,
    ends_at          timestamptz,
    max_uses         integer,
    used_count       integer      NOT NULL DEFAULT 0,
    active           boolean      NOT NULL DEFAULT true,
    created_at       timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT promo_codes_pk PRIMARY KEY (id),
    CONSTRAINT promo_codes_code_uk UNIQUE (code),
    CONSTRAINT promo_codes_code_upper CHECK (code = upper(code) AND code ~ '^[A-Z0-9_-]{2,32}$'),
    CONSTRAINT promo_codes_one_kind CHECK ((percent IS NULL) <> (amount_uah IS NULL)),
    CONSTRAINT promo_codes_percent CHECK (percent IS NULL OR percent BETWEEN 1 AND 90),
    CONSTRAINT promo_codes_amount CHECK (amount_uah IS NULL OR amount_uah > 0),
    CONSTRAINT promo_codes_min_order CHECK (min_order_uah >= 0),
    CONSTRAINT promo_codes_uses CHECK (used_count >= 0 AND (max_uses IS NULL OR used_count <= max_uses))
);

INSERT INTO promo_codes (code, percent, first_order_only) VALUES ('FULLA10', 10, true);

-- 4. What the order's total is made of (old orders: no discounts, items = total; NULL is read as the
--    total, so an order written without the column still means «no discounts»).
ALTER TABLE orders
    ADD COLUMN items_uah          integer,
    ADD COLUMN lucky_discount_uah integer NOT NULL DEFAULT 0,
    ADD COLUMN promo_code         varchar(32),
    ADD COLUMN promo_percent      integer,
    ADD COLUMN promo_discount_uah integer NOT NULL DEFAULT 0,
    ADD COLUMN plus_discount_uah  integer NOT NULL DEFAULT 0,
    ADD COLUMN bonus_spent_uah    integer NOT NULL DEFAULT 0;
UPDATE orders SET items_uah = total_uah;
ALTER TABLE orders
    ADD CONSTRAINT orders_discounts CHECK (lucky_discount_uah >= 0 AND promo_discount_uah >= 0
        AND plus_discount_uah >= 0 AND bonus_spent_uah >= 0
        AND total_uah = COALESCE(items_uah, total_uah) - lucky_discount_uah - promo_discount_uah
            - plus_discount_uah - bonus_spent_uah);

-- 5. «Щасливий свайп»: −percent on one product for one buyer until expires_at; used by an order.
--    At most one active offer per buyer (FeedLuckyService, under the buyer's row lock).
CREATE TABLE lucky_offers (
    id         uuid        NOT NULL DEFAULT gen_random_uuid(),
    buyer_id   uuid        NOT NULL,
    product_id uuid        NOT NULL,
    percent    integer     NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    used_at    timestamptz,
    order_id   uuid,
    CONSTRAINT lucky_offers_pk PRIMARY KEY (id),
    CONSTRAINT lucky_offers_buyer_fk FOREIGN KEY (buyer_id) REFERENCES buyer_accounts (id),
    CONSTRAINT lucky_offers_product_fk FOREIGN KEY (product_id) REFERENCES products (id),
    CONSTRAINT lucky_offers_order_fk FOREIGN KEY (order_id) REFERENCES orders (id),
    CONSTRAINT lucky_offers_percent CHECK (percent BETWEEN 1 AND 50),
    CONSTRAINT lucky_offers_used CHECK ((used_at IS NULL) = (order_id IS NULL))
);
CREATE INDEX lucky_offers_buyer_idx ON lucky_offers (buyer_id, created_at DESC);

-- 6. Bonuses: a ledger, the balance is the sum. CASHBACK (+3 % of what was paid, when a brand's
--    part is delivered), SPENT (− paid with bonuses), REFUND (bonuses given back: + spent ones of a
--    cancelled / refunded order, − cashback taken back).
CREATE TABLE bonus_ledger (
    id             uuid        NOT NULL DEFAULT gen_random_uuid(),
    buyer_id       uuid        NOT NULL,
    amount_uah     integer     NOT NULL,
    reason         varchar(10) NOT NULL,
    order_id       uuid,
    brand_order_id uuid,
    created_at     timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT bonus_ledger_pk PRIMARY KEY (id),
    CONSTRAINT bonus_ledger_buyer_fk FOREIGN KEY (buyer_id) REFERENCES buyer_accounts (id),
    CONSTRAINT bonus_ledger_order_fk FOREIGN KEY (order_id) REFERENCES orders (id),
    CONSTRAINT bonus_ledger_brand_order_fk FOREIGN KEY (brand_order_id) REFERENCES brand_orders (id),
    CONSTRAINT bonus_ledger_reason CHECK (reason IN ('cashback', 'spent', 'refund')),
    CONSTRAINT bonus_ledger_amount CHECK (amount_uah <> 0)
);
CREATE INDEX bonus_ledger_buyer_idx ON bonus_ledger (buyer_id, created_at DESC);
-- A brand's part earns cashback once.
CREATE UNIQUE INDEX bonus_ledger_cashback_once ON bonus_ledger (brand_order_id) WHERE reason = 'cashback';
