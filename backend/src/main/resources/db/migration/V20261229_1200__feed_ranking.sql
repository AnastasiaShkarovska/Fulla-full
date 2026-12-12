-- The swipe feed's ranking (ADR-0031).
--
-- product_likes: «Популярне зараз» — anonymous likes per product and hour (a favourite added or a
-- swipe right). No session, IP, email or buyer ID: only the product, the hour and a count. The
-- feed sums the last 24 hours; rows older than that are never read.
CREATE TABLE product_likes (
    product_id uuid        NOT NULL,
    hour       timestamptz NOT NULL,
    likes      integer     NOT NULL DEFAULT 0,
    CONSTRAINT product_likes_pk PRIMARY KEY (product_id, hour),
    CONSTRAINT product_likes_product_fk FOREIGN KEY (product_id) REFERENCES products (id),
    CONSTRAINT product_likes_likes_non_negative CHECK (likes >= 0)
);

CREATE INDEX product_likes_hour_idx ON product_likes (hour);

-- buyer_swipes: a logged-in buyer's liked or skipped products, so they stay out of the feed for
-- 14 days on every device (a guest keeps the same in localStorage only). One row per buyer and
-- product, the latest decision; rows older than 14 days are deleted on the buyer's next write.
CREATE TABLE buyer_swipes (
    buyer_id   uuid        NOT NULL,
    product_id uuid        NOT NULL,
    swiped_at  timestamptz NOT NULL,
    CONSTRAINT buyer_swipes_pk PRIMARY KEY (buyer_id, product_id),
    CONSTRAINT buyer_swipes_buyer_fk FOREIGN KEY (buyer_id) REFERENCES buyer_accounts (id),
    CONSTRAINT buyer_swipes_product_fk FOREIGN KEY (product_id) REFERENCES products (id)
);

CREATE INDEX buyer_swipes_buyer_time_idx ON buyer_swipes (buyer_id, swiped_at);
