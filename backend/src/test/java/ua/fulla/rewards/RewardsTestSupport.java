package ua.fulla.rewards;

import static ua.fulla.CheckoutTestSupport.publishedProduct;
import static ua.fulla.CheckoutTestSupport.variant;

import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import ua.fulla.ReturnsTestSupport;
import ua.fulla.ReturnsTestSupport.Bought;
import ua.fulla.ReturnsTestSupport.Delivered;

/** Rows for the reward tests: orders at a given time, reviews, questions, returns. */
final class RewardsTestSupport {

    private RewardsTestSupport() {}

    /** A brand's product with one size, for its orders and reviews. */
    record Item(UUID brandId, UUID productId, UUID variantId) {}

    static Item item(JdbcClient jdbc, UUID brandId) {
        UUID product = publishedProduct(jdbc, brandId, "Сукня", 1000, null);
        return new Item(brandId, product, variant(jdbc, product, "M", 999));
    }

    /**
     * A brand order of `items` pieces at 1000 грн each, created at `createdAt`, shipped
     * `shipAfter` later (null = not shipped) and delivered a day after shipping when `status`
     * is delivered.
     */
    static Delivered order(JdbcClient jdbc, UUID buyerId, Item item, String status, String payment, int items,
            Instant createdAt, Duration shipAfter) {
        Delivered d = ReturnsTestSupport.order(jdbc, buyerId, item.brandId(), payment,
            "delivered".equals(status) || "shipped".equals(status) ? status : "delivered", 0, null, "fake",
            new Bought(item.productId(), item.variantId(), "Сукня", "M", 1000, items));
        Instant shipped = shipAfter == null ? null : createdAt.plus(shipAfter);
        Instant delivered = "delivered".equals(status) && shipped != null ? shipped.plus(Duration.ofDays(1)) : null;
        jdbc.sql("""
                UPDATE brand_orders SET status = :status, created_at = :created, shipped_at = :shipped,
                       delivered_at = :delivered, ttn = :ttn,
                       cancel_reason = CASE WHEN :status = 'cancelled' THEN 'Немає' END
                WHERE id = :id
                """)
            .param("id", d.brandOrderId()).param("status", status).param("created", ts(createdAt))
            .param("shipped", ts(shipped)).param("delivered", ts(delivered))
            .param("ttn", shipped == null ? null : "20450000000001")
            .update();
        return d;
    }

    /** A completed order (card, delivered) of `items` pieces delivered at `deliveredAt`. */
    static Delivered completed(JdbcClient jdbc, UUID buyerId, Item item, int items, Instant deliveredAt) {
        Instant created = deliveredAt.minus(Duration.ofDays(2));
        return order(jdbc, buyerId, item, "delivered", "card", items, created, Duration.ofDays(1));
    }

    /** Sets the payment state of a brand order (pending, failed, refunded…). */
    static void payment(JdbcClient jdbc, Delivered d, String status) {
        jdbc.sql("UPDATE brand_orders SET payment_status = :s WHERE id = :id")
            .param("s", status).param("id", d.brandOrderId()).update();
    }

    /** Makes the order the brand's own: its email is the brand account's email. */
    static void ownOrder(JdbcClient jdbc, Delivered d, UUID brandId) {
        jdbc.sql("UPDATE orders SET email = (SELECT email FROM brand_accounts WHERE id = :brand) WHERE id = :id")
            .param("brand", brandId).param("id", d.orderId()).update();
    }

    /** A return request of `quantity` pieces of the order's first line, in `status`. */
    static void returned(JdbcClient jdbc, Delivered d, UUID buyerId, UUID brandId, int quantity, String status) {
        UUID id = jdbc.sql("""
                INSERT INTO return_requests (brand_order_id, order_id, buyer_id, brand_id, type, reason, status,
                                             shipping_payer, payment_method, refund_amount_uah, reject_reason,
                                             back_ttn, refunded_at)
                VALUES (:bo, :order, :buyer, :brand, 'return', 'disliked', :status, 'buyer', 'card', 1000,
                        CASE WHEN :status = 'rejected' THEN 'Ні' END,
                        CASE WHEN :status IN ('shipped_back', 'received', 'refund_failed', 'refunded')
                            THEN '20450000000002' END,
                        CASE WHEN :status = 'refunded' THEN now() END)
                RETURNING id
                """)
            .param("bo", d.brandOrderId()).param("order", d.orderId()).param("buyer", buyerId)
            .param("brand", brandId).param("status", status)
            .query(UUID.class).single();
        jdbc.sql("""
                INSERT INTO return_items (return_id, order_item_id, quantity, unit_price_uah)
                VALUES (:r, :item, :qty, 1000)
                """)
            .param("r", id).param("item", d.itemIds().get(0)).param("qty", quantity).update();
    }

    static void review(JdbcClient jdbc, UUID productId, UUID buyerId, int rating, Instant at) {
        jdbc.sql("""
                INSERT INTO product_reviews (product_id, buyer_id, rating, text, created_at, updated_at)
                VALUES (:product, :buyer, :rating, 'Добре', :at, :at)
                """)
            .param("product", productId).param("buyer", buyerId).param("rating", rating).param("at", ts(at))
            .update();
    }

    /** A question thread asked at `askedAt`, answered `answerAfter` later (null = unanswered). */
    static void question(JdbcClient jdbc, Item item, UUID buyerId, Instant askedAt, Duration answerAfter) {
        UUID id = jdbc.sql("""
                INSERT INTO product_questions (product_id, brand_id, buyer_id, topic, created_at, updated_at)
                VALUES (:product, :brand, :buyer, 'size', :at, :at) RETURNING id
                """)
            .param("product", item.productId()).param("brand", item.brandId()).param("buyer", buyerId)
            .param("at", ts(askedAt))
            .query(UUID.class).single();
        jdbc.sql("""
                INSERT INTO question_messages (question_id, author_type, text, created_at)
                VALUES (:q, 'buyer', 'Який розмір?', :at)
                """)
            .param("q", id).param("at", ts(askedAt)).update();
        if (answerAfter != null) {
            jdbc.sql("""
                    INSERT INTO question_messages (question_id, author_type, text, created_at)
                    VALUES (:q, 'brand', 'M', :at)
                    """)
                .param("q", id).param("at", ts(askedAt.plus(answerAfter))).update();
        }
    }

    static OffsetDateTime ts(Instant instant) {
        return instant == null ? null : instant.atOffset(ZoneOffset.UTC);
    }
}
