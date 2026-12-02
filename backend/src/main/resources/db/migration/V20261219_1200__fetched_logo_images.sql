-- Brand tile logos downloaded from the brand's or the source's own site and kept in `images`
-- (ADR-0007), so the tile no longer depends on someone else's URL (a moved logo file was a broken
-- tile, 2026-12-02). Found by the dev import (ADR-0014 demo sources, ADR-0017 brand site import);
-- only PNG/JPEG/WEBP are stored, SVG never (the URL is kept as before).
--
-- A downloaded logo has no uploading brand: uploaded_by NULL. No brand owns it (T-8:
-- isOwnedBy is false for every brand), so no card or profile can reference it.
ALTER TABLE images ALTER COLUMN uploaded_by DROP NOT NULL;

-- The background the stored logo reads on, found from its pixels: 'dark' for a light logo on a
-- transparent background, 'light' for a dark one, '#rrggbb' for a logo with its own background.
-- It belongs to the stored picture, not to the config's logo-background (that one is for logo_url).
ALTER TABLE catalog_sources
    ADD COLUMN logo_image_id uuid NULL,
    ADD COLUMN logo_image_background varchar(7) NULL,
    ADD CONSTRAINT catalog_sources_logo_image_fk FOREIGN KEY (logo_image_id) REFERENCES images (id),
    ADD CONSTRAINT catalog_sources_logo_image_background
        CHECK (logo_image_background IN ('light', 'dark') OR logo_image_background ~ '^#[0-9a-f]{6}$');

ALTER TABLE brand_imports
    ADD COLUMN site_logo_image_id uuid NULL,
    ADD COLUMN site_logo_image_background varchar(7) NULL,
    ADD CONSTRAINT brand_imports_site_logo_image_fk FOREIGN KEY (site_logo_image_id) REFERENCES images (id),
    ADD CONSTRAINT brand_imports_site_logo_image_background
        CHECK (site_logo_image_background IN ('light', 'dark') OR site_logo_image_background ~ '^#[0-9a-f]{6}$');
