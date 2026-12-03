-- ADR-0029: orders. One order of a buyer (contacts, delivery, total, payment) is split into one
-- brand order per brand (its lines, subtotal, status, ТТН). Lines keep a copy of the name, size
-- and price at the moment of the order. Nothing about cards: FULLA never stores card data.
-- Values are lower case in the DB and UPPER_CASE in JSON, like products.status.

CREATE SEQUENCE order_number_seq START 1;

CREATE TABLE orders (
    id                uuid         NOT NULL DEFAULT gen_random_uuid(),
    number            varchar(20)  NOT NULL,
    buyer_id          uuid,
    guest_token       uuid,
    first_name        varchar(50)  NOT NULL,
    last_name         varchar(50)  NOT NULL,
    phone             varchar(13)  NOT NULL,
    email             varchar(254) NOT NULL,
    delivery_method   varchar(20)  NOT NULL,
    city_ref          varchar(64)  NOT NULL,
    city_name         varchar(200) NOT NULL,
    warehouse_ref     varchar(64),
    warehouse_name    varchar(300),
    address           varchar(300),
    payment_method    varchar(10)  NOT NULL,
    payment_status    varchar(10)  NOT NULL,
    total_uah         integer      NOT NULL,
    reserved_until    timestamptz,
    stock_released_at timestamptz,
    created_at        timestamptz  NOT NULL DEFAULT now(),
    updated_at        timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT orders_pk PRIMARY KEY (id),
    CONSTRAINT orders_number_uk UNIQUE (number),
    CONSTRAINT orders_buyer_fk FOREIGN KEY (buyer_id) REFERENCES buyer_accounts (id),
    CONSTRAINT orders_owner CHECK (buyer_id IS NOT NULL OR guest_token IS NOT NULL),
    CONSTRAINT orders_number_format CHECK (number ~ '^FUL-[0-9]{4}-[0-9]{6,}$'),
    CONSTRAINT orders_phone_format CHECK (phone ~ '^\+380[0-9]{9}$'),
    CONSTRAINT orders_delivery_method CHECK (delivery_method IN ('np_warehouse', 'np_postomat', 'np_courier')),
    CONSTRAINT orders_delivery_target CHECK (
        (delivery_method = 'np_courier' AND address IS NOT NULL)
        OR (delivery_method <> 'np_courier' AND warehouse_ref IS NOT NULL AND warehouse_name IS NOT NULL)),
    CONSTRAINT orders_payment_method CHECK (payment_method IN ('card', 'cod')),
    CONSTRAINT orders_payment_status CHECK (payment_status IN ('pending', 'paid', 'failed', 'refunded', 'cod')),
    CONSTRAINT orders_cod_status CHECK ((payment_method = 'cod') = (payment_status = 'cod')),
    CONSTRAINT orders_total CHECK (total_uah > 0)
);

CREATE INDEX orders_buyer_idx ON orders (buyer_id, created_at DESC) WHERE buyer_id IS NOT NULL;
CREATE INDEX orders_guest_idx ON orders (guest_token) WHERE guest_token IS NOT NULL;
CREATE INDEX orders_reservation_idx ON orders (reserved_until)
    WHERE payment_status = 'pending' AND stock_released_at IS NULL;

CREATE TABLE brand_orders (
    id            uuid         NOT NULL DEFAULT gen_random_uuid(),
    order_id      uuid         NOT NULL,
    brand_id      uuid         NOT NULL,
    status        varchar(10)  NOT NULL DEFAULT 'new',
    subtotal_uah  integer      NOT NULL,
    ttn           varchar(14),
    cancel_reason varchar(500),
    confirmed_at  timestamptz,
    shipped_at    timestamptz,
    delivered_at  timestamptz,
    cancelled_at  timestamptz,
    created_at    timestamptz  NOT NULL DEFAULT now(),
    updated_at    timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT brand_orders_pk PRIMARY KEY (id),
    CONSTRAINT brand_orders_order_fk FOREIGN KEY (order_id) REFERENCES orders (id),
    CONSTRAINT brand_orders_brand_fk FOREIGN KEY (brand_id) REFERENCES brand_accounts (id),
    CONSTRAINT brand_orders_one_per_brand UNIQUE (order_id, brand_id),
    CONSTRAINT brand_orders_status CHECK (status IN ('new', 'confirmed', 'shipped', 'delivered', 'cancelled')),
    CONSTRAINT brand_orders_ttn_format CHECK (ttn IS NULL OR ttn ~ '^[0-9]{14}$'),
    CONSTRAINT brand_orders_shipped_has_ttn CHECK (status NOT IN ('shipped', 'delivered') OR ttn IS NOT NULL),
    CONSTRAINT brand_orders_cancel_reason CHECK (status <> 'cancelled' OR cancel_reason IS NOT NULL),
    CONSTRAINT brand_orders_subtotal CHECK (subtotal_uah > 0)
);

CREATE INDEX brand_orders_brand_idx ON brand_orders (brand_id, created_at DESC);

CREATE TABLE order_items (
    id             uuid          NOT NULL DEFAULT gen_random_uuid(),
    brand_order_id uuid          NOT NULL,
    product_id     uuid          NOT NULL,
    variant_id     uuid          NOT NULL,
    product_name   varchar(100)  NOT NULL,
    size_label     varchar(40)   NOT NULL,
    color          varchar(50)   NOT NULL DEFAULT '',
    sku            varchar(64),
    photo_url      varchar(2048),
    unit_price_uah integer       NOT NULL,
    quantity       integer       NOT NULL,
    CONSTRAINT order_items_pk PRIMARY KEY (id),
    CONSTRAINT order_items_brand_order_fk FOREIGN KEY (brand_order_id) REFERENCES brand_orders (id),
    CONSTRAINT order_items_product_fk FOREIGN KEY (product_id) REFERENCES products (id),
    CONSTRAINT order_items_variant_fk FOREIGN KEY (variant_id) REFERENCES product_variants (id),
    CONSTRAINT order_items_price CHECK (unit_price_uah > 0),
    CONSTRAINT order_items_quantity CHECK (quantity BETWEEN 1 AND 99)
);

CREATE INDEX order_items_brand_order_idx ON order_items (brand_order_id);
