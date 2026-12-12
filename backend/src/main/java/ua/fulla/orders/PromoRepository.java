package ua.fulla.orders;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import ua.fulla.common.Timestamps;

/** Promo codes («Знижки й акції»): a code is stored in upper case. */
@Repository
class PromoRepository {

    record PromoRow(UUID id, String code, Integer percent, Integer amountUah, int minOrderUah,
            boolean firstOrderOnly, Instant startsAt, Instant endsAt, Integer maxUses, int usedCount,
            boolean active) {

        /** Started, not ended and not used up at {@code now}. */
        boolean current(Instant now) {
            return (startsAt == null || !startsAt.isAfter(now)) && (endsAt == null || endsAt.isAfter(now))
                && (maxUses == null || usedCount < maxUses);
        }
    }

    private final JdbcClient jdbc;

    PromoRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    Optional<PromoRow> find(String code) {
        return jdbc.sql("""
                SELECT id, code, percent, amount_uah, min_order_uah, first_order_only, starts_at, ends_at,
                       max_uses, used_count, active
                FROM promo_codes WHERE code = :code
                """)
            .param("code", code)
            .query((rs, n) -> new PromoRow(rs.getObject("id", UUID.class), rs.getString("code"),
                (Integer) rs.getObject("percent"), (Integer) rs.getObject("amount_uah"), rs.getInt("min_order_uah"),
                rs.getBoolean("first_order_only"), Timestamps.instant(rs, "starts_at"),
                Timestamps.instant(rs, "ends_at"), (Integer) rs.getObject("max_uses"), rs.getInt("used_count"),
                rs.getBoolean("active")))
            .optional();
    }

    /**
     * One use of the code, in the order's transaction: a single conditional UPDATE, so two orders
     * can never both take the last use. False when the code is no longer current.
     */
    boolean use(UUID id) {
        return jdbc.sql("""
                UPDATE promo_codes SET used_count = used_count + 1
                WHERE id = :id AND active
                  AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now())
                  AND (max_uses IS NULL OR used_count < max_uses)
                """)
            .param("id", id)
            .update() == 1;
    }

    /**
     * Does this buyer, browser or email already have an order (a «first order only» code)?
     * Orders whose card payment failed or was refunded don't count.
     */
    boolean hasOrders(UUID buyerId, UUID guestToken, String email) {
        return jdbc.sql("""
                SELECT EXISTS (SELECT 1 FROM orders
                               WHERE payment_status NOT IN ('failed', 'refunded')
                                 AND (buyer_id = CAST(:buyer AS uuid) OR guest_token = CAST(:guest AS uuid)
                                      OR lower(email) = CAST(:email AS varchar)))
                """)
            .param("buyer", buyerId)
            .param("guest", guestToken)
            .param("email", email)
            .query(Boolean.class)
            .single();
    }
}
