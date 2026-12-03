-- ADR-0029: the cart. A guest's cart is found by the random token of the FULLA_CART cookie,
-- a buyer's by the account (one cart per buyer). After login the guest cart is merged into the
-- buyer's and removed. Cart lines are not business records: they are deleted when the buyer
-- removes them or places the order (ADR-0029 allows DELETE on these two tables only).
-- Prices are never stored here: they are read from products every time.

CREATE TABLE carts (
    id          uuid        NOT NULL DEFAULT gen_random_uuid(),
    buyer_id    uuid,
    guest_token uuid,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT carts_pk PRIMARY KEY (id),
    CONSTRAINT carts_buyer_fk FOREIGN KEY (buyer_id) REFERENCES buyer_accounts (id),
    CONSTRAINT carts_buyer_uk UNIQUE (buyer_id),
    CONSTRAINT carts_guest_uk UNIQUE (guest_token),
    CONSTRAINT carts_one_owner CHECK ((buyer_id IS NULL) <> (guest_token IS NULL))
);

CREATE TABLE cart_items (
    cart_id    uuid        NOT NULL,
    variant_id uuid        NOT NULL,
    quantity   integer     NOT NULL,
    added_at   timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT cart_items_pk PRIMARY KEY (cart_id, variant_id),
    CONSTRAINT cart_items_cart_fk FOREIGN KEY (cart_id) REFERENCES carts (id) ON DELETE CASCADE,
    CONSTRAINT cart_items_variant_fk FOREIGN KEY (variant_id) REFERENCES product_variants (id),
    CONSTRAINT cart_items_quantity CHECK (quantity BETWEEN 1 AND 99)
);
