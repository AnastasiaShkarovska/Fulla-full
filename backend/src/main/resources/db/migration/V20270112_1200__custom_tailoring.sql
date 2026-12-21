-- «Пошиття під мірки покупця» (2027-01-12): a brand may sew a product to the buyer's own
-- measurements, for a surcharge and in some days.
--
-- products: the brand's settings (cabinet, «Пошиття під мірки»). required_measurements holds
-- keys of the fixed list in ua.fulla.common.Measurements (height, chest, waist, hips,
-- sleeve, inseam, shoulders); the code checks the keys, the table only their form.
ALTER TABLE products
    ADD COLUMN custom_tailoring_enabled boolean NOT NULL DEFAULT false,
    ADD COLUMN custom_surcharge_uah     integer NOT NULL DEFAULT 0,
    ADD COLUMN lead_time_min_days       integer,
    ADD COLUMN lead_time_max_days       integer,
    ADD COLUMN required_measurements    text[]  NOT NULL DEFAULT '{}',
    ADD CONSTRAINT products_custom_surcharge CHECK (custom_surcharge_uah BETWEEN 0 AND 1000000),
    ADD CONSTRAINT products_lead_time CHECK (
        (lead_time_min_days IS NULL AND lead_time_max_days IS NULL)
        OR (lead_time_min_days BETWEEN 1 AND 365 AND lead_time_max_days BETWEEN lead_time_min_days AND 365)),
    ADD CONSTRAINT products_tailoring_complete CHECK (
        NOT custom_tailoring_enabled
        OR (lead_time_min_days IS NOT NULL AND cardinality(required_measurements) > 0));

-- The «Під мірки» line of a card is one more variant: managed_by 'tailor', no stock (sewn to
-- order), size_label 'Під мірки'; active while the card's tailoring is on. The cart, the order
-- and the stock reservation then treat it like any size; the public size list leaves it out.
ALTER TABLE product_variants DROP CONSTRAINT product_variants_managed_by;
ALTER TABLE product_variants ADD CONSTRAINT product_variants_managed_by
    CHECK (managed_by IN ('sizes', 'brand', 'tailor'));
CREATE UNIQUE INDEX product_variants_one_tailor ON product_variants (product_id) WHERE managed_by = 'tailor';

-- A cart line «під мірки»: the measurements (centimetres by key) and the buyer's comment.
-- Both are NULL on an ordinary size.
ALTER TABLE cart_items
    ADD COLUMN measurements        jsonb,
    ADD COLUMN measurement_comment varchar(500),
    ADD CONSTRAINT cart_items_measurements CHECK (measurements IS NULL OR jsonb_typeof(measurements) = 'object');

-- The same on the ordered item, with the sewing time promised at the order (the brand may
-- change its settings later).
ALTER TABLE order_items
    ADD COLUMN measurements        jsonb,
    ADD COLUMN measurement_comment varchar(500),
    ADD COLUMN lead_time_min_days  integer,
    ADD COLUMN lead_time_max_days  integer,
    ADD CONSTRAINT order_items_measurements CHECK (measurements IS NULL OR jsonb_typeof(measurements) = 'object');

-- «Мої мірки»: the buyer's last entered measurements, offered on the next «Під мої мірки».
-- Only the buyer reads, changes and removes them (DELETE: the buyer's own choice).
CREATE TABLE buyer_measurements (
    buyer_id     uuid        NOT NULL,
    measurements jsonb       NOT NULL,
    updated_at   timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT buyer_measurements_pk PRIMARY KEY (buyer_id),
    CONSTRAINT buyer_measurements_buyer_fk FOREIGN KEY (buyer_id) REFERENCES buyer_accounts (id),
    CONSTRAINT buyer_measurements_object CHECK (jsonb_typeof(measurements) = 'object')
);
