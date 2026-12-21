-- A review only from a buyer who bought the product and received it (2026-12-21): the review is
-- tied to the order line it rates (order_item_id) — «Покупка підтверджена». Received = the brand
-- order is 'delivered'. Still one review per buyer and product (the UNIQUE key stays): a repeat
-- order of the same product changes the one review, it gives no second one; one order line
-- carries at most one review.
ALTER TABLE product_reviews ADD COLUMN order_item_id uuid;

ALTER TABLE product_reviews
    ADD CONSTRAINT product_reviews_order_item_fk FOREIGN KEY (order_item_id) REFERENCES order_items (id);

CREATE UNIQUE INDEX product_reviews_order_item_uq ON product_reviews (order_item_id)
    WHERE order_item_id IS NOT NULL;

-- The reviews written before: none is deleted. One that matches a received purchase of its
-- buyer gets that line (the first delivered one) and its size; the others stay, unmarked.
UPDATE product_reviews r
SET order_item_id = (
        SELECT oi.id
        FROM order_items oi
        JOIN brand_orders bo ON bo.id = oi.brand_order_id
        JOIN orders o ON o.id = bo.order_id
        WHERE o.buyer_id = r.buyer_id AND oi.product_id = r.product_id AND bo.status = 'delivered'
        ORDER BY bo.delivered_at NULLS LAST, oi.id
        LIMIT 1);

UPDATE product_reviews r
SET size_label = oi.size_label
FROM order_items oi
WHERE oi.id = r.order_item_id;

UPDATE product_reviews SET verified_purchase = (order_item_id IS NOT NULL);

-- «Покупка підтверджена» is exactly «tied to a received order line».
ALTER TABLE product_reviews
    ADD CONSTRAINT product_reviews_verified_item CHECK (verified_purchase = (order_item_id IS NOT NULL));
