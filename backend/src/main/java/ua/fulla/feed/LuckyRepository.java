package ua.fulla.feed;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import ua.fulla.common.Timestamps;

/** «Щасливий свайп»: lucky_offers. Active = not used and not expired. */
@Repository
class LuckyRepository {

    private final JdbcClient jdbc;

    LuckyRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** One decision at a time per buyer: «at most one active offer» can't be raced. */
    void lockBuyer(UUID buyerId) {
        jdbc.sql("SELECT id FROM buyer_accounts WHERE id = :buyer FOR UPDATE")
            .param("buyer", buyerId)
            .query(UUID.class)
            .optional();
    }

    Optional<LuckyService.Offer> active(UUID buyerId) {
        return jdbc.sql("""
                SELECT product_id, percent, expires_at FROM lucky_offers
                WHERE buyer_id = :buyer AND used_at IS NULL AND expires_at > now()
                ORDER BY created_at DESC
                LIMIT 1
                """)
            .param("buyer", buyerId)
            .query((rs, n) -> new LuckyService.Offer(rs.getObject("product_id", UUID.class), rs.getInt("percent"),
                Timestamps.instant(rs, "expires_at")))
            .optional();
    }

    int countActive(UUID buyerId) {
        return jdbc.sql("""
                SELECT count(*) FROM lucky_offers WHERE buyer_id = :buyer AND used_at IS NULL AND expires_at > now()
                """)
            .param("buyer", buyerId)
            .query(Integer.class)
            .single();
    }

    /** When the buyer's last offer was made; null before the first one. */
    Optional<Instant> lastCreatedAt(UUID buyerId) {
        return jdbc.sql("SELECT max(created_at) AS at FROM lucky_offers WHERE buyer_id = :buyer")
            .param("buyer", buyerId)
            .query((rs, n) -> Timestamps.instant(rs, "at"))
            .optional();
    }

    int count(UUID buyerId) {
        return jdbc.sql("SELECT count(*) FROM lucky_offers WHERE buyer_id = :buyer")
            .param("buyer", buyerId)
            .query(Integer.class)
            .single();
    }

    void insert(UUID buyerId, UUID productId, int percent, Instant expiresAt) {
        jdbc.sql("""
                INSERT INTO lucky_offers (buyer_id, product_id, percent, expires_at)
                VALUES (:buyer, :product, :percent, :expires)
                """)
            .param("buyer", buyerId)
            .param("product", productId)
            .param("percent", percent)
            .param("expires", java.sql.Timestamp.from(expiresAt))
            .update();
    }

    /** The order took the offer: one conditional UPDATE (false when it expired or was used meanwhile). */
    boolean use(UUID buyerId, UUID productId, UUID orderId) {
        return jdbc.sql("""
                UPDATE lucky_offers SET used_at = now(), order_id = :order
                WHERE buyer_id = :buyer AND product_id = :product AND used_at IS NULL AND expires_at > now()
                """)
            .param("buyer", buyerId)
            .param("product", productId)
            .param("order", orderId)
            .update() >= 1;
    }
}
