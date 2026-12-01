-- Demo catalogue import, whole catalogue (ADR-0014, addendum 2026-12-01; profile dev only):
-- the import walks a source's catalogue over several runs and remembers where it stopped.

ALTER TABLE catalog_sources
    -- Where the current pass stopped: an importer-specific position (the last sitemap URL read,
    -- the next Shopify page). NULL = the next run starts from the beginning.
    ADD COLUMN crawl_cursor            text,
    -- Start of the current pass over the whole catalogue (NULL = no pass in progress). Cards not
    -- synced since this time when the pass ends are no longer on the site and are hidden.
    ADD COLUMN crawl_pass_started_at   timestamptz,
    -- End of the last complete pass; after one, pages changed since then are read first.
    ADD COLUMN crawl_pass_completed_at timestamptz,
    -- False once a page of the current pass failed: the pass then hides nothing.
    ADD COLUMN crawl_pass_clean        boolean NOT NULL DEFAULT true,
    -- HTTP validators of the source's listing (the Всі. Свої feed) for a conditional request.
    ADD COLUMN listing_etag            varchar(300),
    ADD COLUMN listing_last_modified   varchar(100);

ALTER TABLE products
    -- The page the import read the card from (a sitemap URL or the product URL), and its
    -- <lastmod> / updated_at as the site gave it: an unchanged page is not fetched again.
    ADD COLUMN source_page_url text,
    ADD COLUMN source_lastmod  varchar(40);

CREATE INDEX products_source_page_url_ix ON products (source_id, source_page_url)
    WHERE source_id IS NOT NULL;
