-- Всі. Свої (demo source vsisvoi): from now on it is read by a fixed list of 25 collections, at most
-- 15 cards each, without the cap of 300 (ADR-0014 and ADR-0020, addenda 2026-12-03; the list is in
-- application-dev.yml). The feed request is conditional: with the stored validators an unchanged
-- feed answers 304 and the run stores and hides nothing, so the old 300 cards (only 4 collections
-- with more than 20) would stay until the feed changes. Forget the validators once: the next run
-- reads the whole feed and its complete pass applies the new selection.
-- Data only; on a database without the source (prod, a fresh dev DB) it changes nothing.
UPDATE catalog_sources
SET listing_etag = NULL,
    listing_last_modified = NULL
WHERE code = 'vsisvoi';
