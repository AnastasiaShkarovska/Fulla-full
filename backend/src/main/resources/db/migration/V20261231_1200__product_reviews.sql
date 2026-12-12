-- Product reviews: a buyer rates a product and writes about it; the brand reads and answers
-- them in its cabinet (/brand/reviews). One review per buyer and product (the UNIQUE key: a
-- second write updates it). verified_purchase is set on every write: the buyer has an order
-- with this product whose brand order is not cancelled («Купила на FULLA»). A brand's report
-- hides a review (status hidden); hidden ones are never listed. «Видалити» by the buyer sets
-- status deleted (no DELETE on business tables): never listed, and a new write by the same buyer
-- brings the row back as published. seen_by_brand_at = null makes
-- the review «нове» in the cabinet; an edit by the buyer clears it again (the reply stays).
CREATE TABLE product_reviews (
    id                uuid          NOT NULL DEFAULT gen_random_uuid(),
    product_id        uuid          NOT NULL,
    buyer_id          uuid          NOT NULL,
    rating            smallint      NOT NULL,
    text              varchar(1000) NOT NULL,
    size_label        varchar(40),
    fit               varchar(16),
    verified_purchase boolean       NOT NULL DEFAULT false,
    status            varchar(10)   NOT NULL DEFAULT 'published',
    brand_reply       varchar(1000),
    brand_replied_at  timestamptz,
    seen_by_brand_at  timestamptz,
    created_at        timestamptz   NOT NULL DEFAULT now(),
    updated_at        timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT product_reviews_pk PRIMARY KEY (id),
    CONSTRAINT product_reviews_product_fk FOREIGN KEY (product_id) REFERENCES products (id),
    CONSTRAINT product_reviews_buyer_fk FOREIGN KEY (buyer_id) REFERENCES buyer_accounts (id),
    CONSTRAINT product_reviews_one_per_buyer UNIQUE (product_id, buyer_id),
    CONSTRAINT product_reviews_rating CHECK (rating BETWEEN 1 AND 5),
    CONSTRAINT product_reviews_text CHECK (char_length(btrim(text)) BETWEEN 1 AND 1000),
    CONSTRAINT product_reviews_fit CHECK (fit IS NULL OR fit IN ('true_to_size', 'runs_small', 'runs_large')),
    CONSTRAINT product_reviews_status CHECK (status IN ('published', 'hidden', 'deleted')),
    CONSTRAINT product_reviews_reply CHECK (brand_reply IS NULL OR char_length(btrim(brand_reply)) BETWEEN 1 AND 1000),
    CONSTRAINT product_reviews_reply_time CHECK ((brand_reply IS NULL) = (brand_replied_at IS NULL))
);

-- The product's reviews by date / rating, and a buyer's writes of the last hour (rate limit).
CREATE INDEX product_reviews_product_idx ON product_reviews (product_id, status, created_at DESC);
CREATE INDEX product_reviews_buyer_time_idx ON product_reviews (buyer_id, updated_at);
