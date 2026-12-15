-- ADR-0032 «Банер бренду: три режими»: how the brand's slide of the hero carousel on the home page
-- looks. AUTO (default) = two photos of the brand's Published cards chosen by FULLA; WIDE = one
-- landscape photo of the brand (hero_photo_url) over the whole right part of the slide; PAIR = two
-- portrait photos of the brand (hero_photo_url, hero_photo_url_2) in the two photo cards.
-- The photos stay stored in AUTO, so the brand can go back to its own mode.
-- A photo is an external https:// URL (ADR-0007) or an image the brand uploaded,
-- '/api/images/<uuid>' (lower case); the service checks that the image is the brand's own (T-8).
ALTER TABLE brand_profiles
    ADD COLUMN hero_mode varchar(10) NOT NULL DEFAULT 'AUTO',
    ADD COLUMN hero_photo_url_2 varchar(2048) NULL,
    ADD CONSTRAINT brand_profiles_hero_mode_check CHECK (hero_mode IN ('AUTO', 'WIDE', 'PAIR')),
    DROP CONSTRAINT brand_profiles_hero_photo_url_https,
    ADD CONSTRAINT brand_profiles_hero_photo_url_source CHECK (
        hero_photo_url IS NULL
        OR hero_photo_url LIKE 'https://%'
        OR hero_photo_url ~ '^/api/images/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
    ADD CONSTRAINT brand_profiles_hero_photo_url_2_source CHECK (
        hero_photo_url_2 IS NULL
        OR hero_photo_url_2 LIKE 'https://%'
        OR hero_photo_url_2 ~ '^/api/images/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');

-- Until now a stored photo was "one photo over the whole slide": that is WIDE.
UPDATE brand_profiles SET hero_mode = 'WIDE' WHERE hero_photo_url IS NOT NULL;
