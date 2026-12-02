-- Conditional requests for the brand's feed (ADR-0017, addendum 2026-12-02 (4)). Confirmed by the
-- product owner before the migration (2026-12-02). Only new nullable / defaulted columns.
--   feed_etag, feed_last_modified: the ETag / Last-Modified of the feed as last imported in full,
--     sent back as If-None-Match / If-Modified-Since on the next sync (the HTTP date as received);
--   feed_validated_url: the feed URL they belong to (another URL in the profile → not sent);
--   feed_fetched_at: when the feed was last downloaded and imported («Фід не змінювався з …»);
--   feed_not_modified: the last run got 304 Not Modified, so nothing was read or re-imported.
ALTER TABLE brand_imports
    ADD COLUMN feed_etag           varchar(300)  NULL,
    ADD COLUMN feed_last_modified  varchar(100)  NULL,
    ADD COLUMN feed_validated_url  varchar(2048) NULL,
    ADD COLUMN feed_fetched_at     timestamptz   NULL,
    ADD COLUMN feed_not_modified   boolean       NOT NULL DEFAULT false,
    ADD CONSTRAINT brand_imports_feed_validated_url_https
        CHECK (feed_validated_url IS NULL OR feed_validated_url LIKE 'https://%'),
    -- Validators and the fetch time exist only for a stored feed URL.
    ADD CONSTRAINT brand_imports_feed_validators
        CHECK (feed_validated_url IS NOT NULL
               OR (feed_etag IS NULL AND feed_last_modified IS NULL AND feed_fetched_at IS NULL));
