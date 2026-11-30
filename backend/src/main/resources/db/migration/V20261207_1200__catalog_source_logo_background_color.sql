-- Demo import (ADR-0014, dev only), ADR-0015 addendum 2026-11-30: besides 'light' and 'dark',
-- logo_background may be the logo's own background colour '#rrggbb' (lower case), so the whole
-- logo area of the brand tile has that colour. Set by the importer on every start, not here.
ALTER TABLE catalog_sources
    DROP CONSTRAINT catalog_sources_logo_background,
    ALTER COLUMN logo_background TYPE varchar(7),
    ADD CONSTRAINT catalog_sources_logo_background
        CHECK (logo_background IN ('light', 'dark') OR logo_background ~ '^#[0-9a-f]{6}$');
