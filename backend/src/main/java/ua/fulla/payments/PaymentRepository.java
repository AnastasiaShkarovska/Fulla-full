package ua.fulla.payments;

import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** SQL of {@code payments} and {@code payment_events} (ADR-0029, ADR-0033: one payment per brand order). */
@Repository
class PaymentRepository {

    /** {@code brandOrderId} / {@code brandId}: null only for a payment of ADR-0029 (a whole order). */
    record Payment(UUID id, UUID orderId, UUID brandOrderId, UUID brandId, String provider, String status,
            int amountUah, int refundedUah) {}

    private final JdbcClient jdbc;

    PaymentRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    UUID insert(UUID orderId, UUID brandOrderId, UUID brandId, String provider, int amountUah) {
        return jdbc.sql("""
                INSERT INTO payments (order_id, brand_order_id, brand_id, provider, amount_uah)
                VALUES (:order, :brandOrder, :brand, :provider, :amount)
                RETURNING id
                """)
            .param("order", orderId).param("brandOrder", brandOrderId).param("brand", brandId)
            .param("provider", provider).param("amount", amountUah)
            .query(UUID.class).single();
    }

    Optional<Payment> find(UUID id) {
        return jdbc.sql("""
                SELECT id, order_id, brand_order_id, brand_id, provider, status, amount_uah, refunded_uah
                FROM payments WHERE id = :id
                """)
            .param("id", id)
            .query(PaymentRepository::payment)
            .optional();
    }

    /** The paid card payment of a brand order (ADR-0034: what a return is refunded from). */
    Optional<Payment> paidOfBrandOrder(UUID brandOrderId) {
        return jdbc.sql("""
                SELECT id, order_id, brand_order_id, brand_id, provider, status, amount_uah, refunded_uah
                FROM payments WHERE brand_order_id = :bo AND status = 'paid'
                ORDER BY created_at DESC LIMIT 1
                """)
            .param("bo", brandOrderId)
            .query(PaymentRepository::payment)
            .optional();
    }

    /** One conditional UPDATE: never more back than was paid; false = it would be. */
    boolean addRefunded(UUID paymentId, int amountUah) {
        return jdbc.sql("""
                UPDATE payments SET refunded_uah = refunded_uah + :amount, updated_at = now()
                WHERE id = :id AND status = 'paid' AND refunded_uah + :amount <= amount_uah
                """)
            .param("id", paymentId).param("amount", amountUah)
            .update() == 1;
    }

    private static Payment payment(java.sql.ResultSet rs, int rowNum) throws java.sql.SQLException {
        return new Payment(rs.getObject("id", UUID.class), rs.getObject("order_id", UUID.class),
            rs.getObject("brand_order_id", UUID.class), rs.getObject("brand_id", UUID.class),
            rs.getString("provider"), rs.getString("status"), rs.getInt("amount_uah"), rs.getInt("refunded_uah"));
    }

    /** The brand whose keys sign the payments of this brand order (from its own payment rows). */
    Optional<UUID> brandOfBrandOrder(UUID brandOrderId) {
        return jdbc.sql("SELECT brand_id FROM payments WHERE brand_order_id = :bo AND brand_id IS NOT NULL LIMIT 1")
            .param("bo", brandOrderId).query(UUID.class).optional();
    }

    /** false = this event was already received (a repeated callback): process nothing. */
    boolean recordEvent(UUID paymentId, String provider, String eventKey, String status) {
        return jdbc.sql("""
                INSERT INTO payment_events (payment_id, provider, event_key, status)
                VALUES (:payment, :provider, :key, :status)
                ON CONFLICT (provider, event_key) DO NOTHING
                """)
            .param("payment", paymentId).param("provider", provider)
            .param("key", eventKey.length() > 200 ? eventKey.substring(0, 200) : eventKey)
            .param("status", status.length() > 30 ? status.substring(0, 30) : status)
            .update() == 1;
    }

    /** One conditional UPDATE (ADR-0009): only from the given statuses; false = nothing changed. */
    boolean changeStatus(UUID paymentId, String to, String providerPaymentId, String... from) {
        return jdbc.sql("""
                UPDATE payments SET status = :to, updated_at = now(),
                    provider_payment_id = COALESCE(:providerId, provider_payment_id)
                WHERE id = :id AND status = ANY(:from)
                """)
            .param("id", paymentId).param("to", to).param("providerId", providerPaymentId)
            .param("from", from)
            .update() == 1;
    }
}
