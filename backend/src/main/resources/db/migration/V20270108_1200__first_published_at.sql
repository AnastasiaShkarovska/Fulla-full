-- «Новинки» (ADR-0036): when a card was published for the FIRST time. Set by the first
-- publication only (ProductRepository: publish, publishMany, upsertImported) and never reset:
-- not by Draft, not by a republish, not by a re-import. published_at stays the feed position.

ALTER TABLE products ADD COLUMN first_published_at timestamptz;

-- The cards on FULLA now: their (last) publication is the best date there is.
UPDATE products SET first_published_at = published_at WHERE published_at IS NOT NULL;

-- Imported cards in Draft (gone from their site for a while) were published when they were
-- imported: without this a returning one would be new again.
UPDATE products SET first_published_at = created_at
WHERE first_published_at IS NULL AND source_id IS NOT NULL;

-- «Новинки» (?new=true): the newest first publications.
CREATE INDEX products_first_published_at_idx ON products (first_published_at DESC)
    WHERE first_published_at IS NOT NULL;
