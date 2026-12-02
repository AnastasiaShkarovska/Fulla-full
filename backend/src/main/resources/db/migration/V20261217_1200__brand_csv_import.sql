-- Brand CSV import (ADR-0017, addendum 2026-12-02 (3)): brands without an online shop upload a
-- table of their products. Confirmed by the product owner before the migration (2026-12-02).
--
-- 1. import_kind: where a brand's imported card comes from — 'site' (ADR-0017, its own website)
--    or 'csv' (an uploaded file; external_id = the brand's «Артикул»). NULL for hand-made cards
--    and for demo-imported cards (ADR-0014, source_id). «Not in the file» touches only 'csv'
--    cards, «Немає на сайті» and the automatic site sync only 'site' cards.
ALTER TABLE products ADD COLUMN import_kind varchar(10);

UPDATE products SET import_kind = 'site' WHERE brand_id IS NOT NULL AND external_id IS NOT NULL;

ALTER TABLE products
    ADD CONSTRAINT products_import_kind_known CHECK (import_kind IS NULL OR import_kind IN ('site', 'csv'));

-- 2. The import columns rule: a CSV card has no source_url (only a site card has one).
ALTER TABLE products DROP CONSTRAINT products_import_columns;

ALTER TABLE products
    ADD CONSTRAINT products_import_columns CHECK (
        CASE WHEN source_id IS NOT NULL
             -- demo import (ADR-0014): source brand, external ID and sync time; no source_url
             THEN source_brand_id IS NOT NULL AND external_id IS NOT NULL AND last_synced_at IS NOT NULL
                  AND source_url IS NULL AND import_kind IS NULL
             -- a brand's card: hand-made (nothing set), from its site, or from a CSV file
             ELSE source_brand_id IS NULL
                  AND (external_id IS NULL) = (import_kind IS NULL)
                  AND (external_id IS NULL) = (last_synced_at IS NULL)
                  AND (source_url IS NOT NULL) = (import_kind IS NOT DISTINCT FROM 'site')
        END);

-- An «Артикул» never collides with a product URL path of the same brand's site import.
ALTER TABLE products DROP CONSTRAINT products_brand_external_uk;
ALTER TABLE products
    ADD CONSTRAINT products_brand_external_uk UNIQUE (brand_id, import_kind, external_id);

-- 3. «Стара ціна» of the file: stored, not shown to buyers yet. Higher than the price is checked
--    by the import, not here (a later hand edit of the price must not fail on it).
ALTER TABLE products
    ADD COLUMN old_price_uah integer,
    ADD CONSTRAINT products_old_price_range
        CHECK (old_price_uah IS NULL OR (old_price_uah > 0 AND old_price_uah <= 1000000));

-- 4. «Фото 2…5» of the file (https:// URLs, checked by the import): stored, not shown yet.
--    photo_url stays the one photo of the card («Фото 1»).
ALTER TABLE products
    ADD COLUMN extra_photo_urls text[] NOT NULL DEFAULT '{}',
    ADD CONSTRAINT products_extra_photo_urls_count CHECK (cardinality(extra_photo_urls) <= 4);
