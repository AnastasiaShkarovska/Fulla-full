-- The optional photo of the brand's slide in the hero carousel of the home page (one photo over
-- the whole slide). An external https:// image URL, stored as it is (ADR-0007: external image
-- URLs are https:// only); NULL = none (the slide takes the first photo of the brand's cards).
ALTER TABLE brand_profiles
    ADD COLUMN hero_photo_url varchar(2048) NULL,
    ADD CONSTRAINT brand_profiles_hero_photo_url_https CHECK (hero_photo_url IS NULL OR hero_photo_url LIKE 'https://%');
