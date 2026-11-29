-- Cities where a brand has shops or showrooms (data-model.md §2.7). city_key is a key of the
-- city directory (frontend/src/shared/cities.json, also on the backend classpath); it is checked
-- by BrandProfileService, not by a foreign key, because the directory is a file, not a table.
-- No row = online only.
CREATE TABLE brand_store_cities (
    brand_id   uuid        NOT NULL,
    city_key   varchar(40) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT brand_store_cities_pk PRIMARY KEY (brand_id, city_key),
    CONSTRAINT brand_store_cities_brand_fk FOREIGN KEY (brand_id) REFERENCES brand_accounts (id),
    CONSTRAINT brand_store_cities_key_format CHECK (city_key ~ '^[a-z][a-z0-9-]{1,39}$')
);
