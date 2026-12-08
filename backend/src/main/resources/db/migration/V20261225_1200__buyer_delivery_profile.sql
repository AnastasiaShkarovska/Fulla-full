-- «Дані для доставки» on /account: a logged-in buyer's recipient and Nova Poshta delivery,
-- filled once and put into /checkout. At most one row per buyer (the buyer is the key); the
-- same formats and rules as orders (V20261222_1400__orders.sql). No email: it is the account's.

CREATE TABLE buyer_delivery_profile (
    buyer_id        uuid         NOT NULL,
    first_name      varchar(50)  NOT NULL,
    last_name       varchar(50)  NOT NULL,
    phone           varchar(13)  NOT NULL,
    delivery_method varchar(20)  NOT NULL,
    city_ref        varchar(64)  NOT NULL,
    city_name       varchar(200) NOT NULL,
    warehouse_ref   varchar(64),
    warehouse_name  varchar(300),
    address         varchar(300),
    updated_at      timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT buyer_delivery_profile_pk PRIMARY KEY (buyer_id),
    CONSTRAINT buyer_delivery_profile_buyer_fk FOREIGN KEY (buyer_id) REFERENCES buyer_accounts (id),
    CONSTRAINT buyer_delivery_profile_phone_format CHECK (phone ~ '^\+380[0-9]{9}$'),
    CONSTRAINT buyer_delivery_profile_method
        CHECK (delivery_method IN ('np_warehouse', 'np_postomat', 'np_courier')),
    CONSTRAINT buyer_delivery_profile_target CHECK (
        (delivery_method = 'np_courier' AND address IS NOT NULL
            AND warehouse_ref IS NULL AND warehouse_name IS NULL)
        OR (delivery_method <> 'np_courier' AND warehouse_ref IS NOT NULL AND warehouse_name IS NOT NULL
            AND address IS NULL))
);
