-- Demo import (ADR-0014, dev only), ADR-0015: the background the source site's logo needs on a
-- brand tile. The logo is only a URL (never downloaded), so the browser cannot measure it; the
-- value comes from `logo-background` of fulla.import.sources. 'dark' = a white/light logo
-- (Всі. Свої) that is invisible on the light tile. Set by the importer on every start, not here.
ALTER TABLE catalog_sources
    ADD COLUMN logo_background varchar(5) NOT NULL DEFAULT 'light',
    ADD CONSTRAINT catalog_sources_logo_background
        CHECK (logo_background IN ('light', 'dark'));
