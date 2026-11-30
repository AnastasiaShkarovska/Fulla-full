-- Demo import (ADR-0014, dev only), ADR-0020: a source that is a marketplace of brands.
-- NULL = the source's brands are separate brands (One By One, Cher'17). A name = the source is
-- one brand with that name (Всі. Свої): its source_brands are shown as collections of it.
-- Set by the importer on every start (INSERT … ON CONFLICT (code) DO UPDATE), not here.
ALTER TABLE catalog_sources
    ADD COLUMN marketplace_name varchar(50),
    ADD CONSTRAINT catalog_sources_marketplace_name_length
        CHECK (marketplace_name IS NULL OR char_length(btrim(marketplace_name)) BETWEEN 2 AND 50);
