-- Colour switching on the open card: the cards of one model in different colours.
-- products.model_key links them, within one owner (brand_id or source_brand_id):
--   'g:<id>'   the demo import split one product of the source (feed group_id / item_group_id,
--              a Shopify product, a JSON-LD ProductGroup) into one card per colour; the first
--              colour keeps the product's external_id, the others get «<id>~c<hash>»;
--   'n:<name>' a card with exactly one colour whose name names it: the name without that
--              colour word («Жіноча бавовняна футболка чорна» → «жіноча бавовняна футболка»).
-- NULL: the card is no colour of a model. Only a key shared by two or more Published cards with
-- different colours makes a model (checked when the feed is read, FeedRepository); written by
-- ProductRepository.indexed (the 'n:' key) and upsertImported (the 'g:' key), no trigger.

ALTER TABLE products
    ADD COLUMN model_key varchar(255),
    ADD CONSTRAINT products_model_key CHECK (model_key IS NULL OR model_key ~ '^[gn]:.+');

CREATE INDEX products_model_key_idx ON products (model_key) WHERE model_key IS NOT NULL;
