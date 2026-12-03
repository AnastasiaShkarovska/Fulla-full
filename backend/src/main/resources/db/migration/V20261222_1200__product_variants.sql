-- ADR-0029 (checkout on the platform, behind fulla.checkout.enabled): the variants of a card.
-- A variant = one size (and colour) with its own stock and SKU. stock IS NULL means
-- «під замовлення / уточнюється»: the variant can be bought, the brand confirms it by hand.
--
-- managed_by:
--   'sizes' - derived from products.sizes (the sizes an import read); refreshed on read,
--             stock always NULL (the brand's own shop sells the same items);
--   'brand' - the brand edited the stock in the cabinet; the import no longer touches them.
-- Variants are never deleted (order items keep pointing at them): a removed one is inactive.

CREATE TABLE product_variants (
    id         uuid        NOT NULL DEFAULT gen_random_uuid(),
    product_id uuid        NOT NULL,
    size_label varchar(40) NOT NULL,
    color      varchar(50) NOT NULL DEFAULT '',
    sku        varchar(64),
    stock      integer,
    active     boolean     NOT NULL DEFAULT true,
    position   integer     NOT NULL DEFAULT 0,
    managed_by varchar(10) NOT NULL DEFAULT 'sizes',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT product_variants_pk PRIMARY KEY (id),
    CONSTRAINT product_variants_product_fk FOREIGN KEY (product_id) REFERENCES products (id),
    CONSTRAINT product_variants_size_uk UNIQUE (product_id, size_label, color),
    CONSTRAINT product_variants_size_label CHECK (char_length(btrim(size_label)) BETWEEN 1 AND 40),
    CONSTRAINT product_variants_stock CHECK (stock IS NULL OR stock BETWEEN 0 AND 100000),
    CONSTRAINT product_variants_sku CHECK (sku IS NULL OR sku ~ '^[A-Za-z0-9._/-]{1,64}$'),
    CONSTRAINT product_variants_managed_by CHECK (managed_by IN ('sizes', 'brand')),
    CONSTRAINT product_variants_sizes_no_stock CHECK (managed_by = 'brand' OR stock IS NULL)
);

CREATE UNIQUE INDEX product_variants_sku_uk ON product_variants (product_id, sku) WHERE sku IS NOT NULL;
