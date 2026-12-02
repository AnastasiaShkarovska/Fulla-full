-- Brand popularity for the order of the «Бренди» tiles (data-model.md §2.10, api.md §2.2):
-- clicks per brand key and UTC day. A click = a tap on a brand tile or «Перейти на сайт бренду».
-- No personal data: no session, IP, email or buyer ID — only the brand key, the day and a count.
-- Rows are never deleted; GET /api/brands sums the last 30 days.

CREATE TABLE brand_clicks (
    brand_key varchar(100) NOT NULL,
    day       date         NOT NULL,
    clicks    integer      NOT NULL DEFAULT 0,
    CONSTRAINT brand_clicks_pk PRIMARY KEY (brand_key, day),
    CONSTRAINT brand_clicks_clicks_non_negative CHECK (clicks >= 0)
);
