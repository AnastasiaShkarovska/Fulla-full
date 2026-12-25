-- «Реклама на FULLA» (/advertise): the requests of brands, shops and event organisers. Only what
-- is needed to write back: no IP address, no account, no browser data. Read by the administrator.
CREATE TABLE advertise_requests (
    id                 uuid          NOT NULL DEFAULT gen_random_uuid(),
    brand_name         varchar(50)   NOT NULL,
    contact_name       varchar(50)   NOT NULL,
    email              varchar(254)  NOT NULL,
    phone              varchar(16),
    formats            varchar(20)[] NOT NULL,
    message            varchar(1000) NOT NULL,
    -- The consent to the privacy policy, given with the form: a request can't be saved without it.
    privacy_consent_at timestamptz   NOT NULL,
    created_at         timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT advertise_requests_pk PRIMARY KEY (id),
    CONSTRAINT advertise_requests_texts CHECK (
        char_length(btrim(brand_name)) >= 2 AND btrim(contact_name) <> '' AND btrim(message) <> ''),
    CONSTRAINT advertise_requests_phone CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
    CONSTRAINT advertise_requests_formats CHECK (cardinality(formats) > 0 AND
        formats <@ ARRAY['home_banner', 'feed_boost', 'weekly_look', 'menu_selection', 'instagram']::varchar(20)[])
);

CREATE INDEX advertise_requests_created_idx ON advertise_requests (created_at DESC, id);
