-- Product search (ADR-0025, data-model.md §3.3): full text + trigram similarity.
-- Both extensions are in the PostgreSQL contrib modules shipped with the embedded Postgres
-- (zonky) and with Neon. unaccent is used on brand names at query time.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

ALTER TABLE products
    -- Weighted words: A name (+ Latin skeleton), B category names, C colours + material,
    -- D description; 'simple' config (no Ukrainian stemmer exists), word forms via prefixes.
    ADD COLUMN search_vector tsvector,
    -- Normalised name, skeleton, category words, colours, material: trigram matching of typos.
    ADD COLUMN search_text   text;

CREATE INDEX products_search_vector_ix ON products USING gin (search_vector);
CREATE INDEX products_search_text_trgm_ix ON products USING gin (search_text gin_trgm_ops);
