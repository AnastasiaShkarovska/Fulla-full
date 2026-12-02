-- «Всі. Свої» (demo source vsisvoi, ADR-0014/0015): its tile showed the og:image banner (a
-- 1200×628 gradient PNG with the name) on its corner colour #92c7ff, because SiteLogo kept looking
-- past the header's SVG logo and stored the first raster picture. SiteLogo now stops at a header
-- SVG; this puts the already-imported source on the same logo: the white /images/logo.svg of the
-- site's header (checked by hand on 2026-12-03), shown on a dark tile. The downloaded banner is
-- no longer referenced (images are never deleted, ADR-0007).
--
-- The home page of vsisvoi.ua is behind a bot challenge now, so a re-import cannot fix it.
-- Data only; on a database without the source (prod, a fresh dev DB) it changes nothing.
UPDATE catalog_sources
SET logo_url = 'https://vsisvoi.ua/images/logo.svg',
    logo_image_id = NULL,
    logo_image_background = 'dark'
WHERE code = 'vsisvoi';
