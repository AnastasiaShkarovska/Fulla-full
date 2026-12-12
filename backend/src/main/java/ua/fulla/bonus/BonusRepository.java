package ua.fulla.bonus;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import ua.fulla.common.Timestamps;

@Repository
class BonusRepository {

    record Entry(int amountUah, String reason, String orderNumber, Instant createdAt) {}

    private final JdbcClient jdbc;

    BonusRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** One write at a time per buyer: the balance read and the new row can't interleave. */
    void lockBuyer(UUID buyerId) {
        jdbc.sql("SELECT id FROM buyer_accounts WHERE id = :buyer FOR UPDATE")
            .param("buyer", buyerId)
            .query(UUID.class)
            .optional();
    }

    int balance(UUID buyerId) {
        return jdbc.sql("SELECT COALESCE(sum(amount_uah), 0) FROM bonus_ledger WHERE buyer_id = :buyer")
            .param("buyer", buyerId)
            .query(Integer.class)
            .single();
    }

    void insert(UUID buyerId, int amountUah, String reason, UUID orderId, UUID brandOrderId) {
        jdbc.sql("""
                INSERT INTO bonus_ledger (buyer_id, amount_uah, reason, order_id, brand_order_id)
                VALUES (:buyer, :amount, :reason, :order, CAST(:brandOrder AS uuid))
                """)
            .param("buyer", buyerId)
            .param("amount", amountUah)
            .param("reason", reason)
            .param("order", orderId)
            .param("brandOrder", brandOrderId)
            .update();
    }

    /** The cashback of one brand's part, once (the partial unique index): false if it was there. */
    boolean insertCashback(UUID buyerId, int amountUah, UUID orderId, UUID brandOrderId) {
        return jdbc.sql("""
                INSERT INTO bonus_ledger (buyer_id, amount_uah, reason, order_id, brand_order_id)
                VALUES (:buyer, :amount, 'cashback', :order, :brandOrder)
                ON CONFLICT (brand_order_id) WHERE reason = 'cashback' DO NOTHING
                """)
            .param("buyer", buyerId)
            .param("amount", amountUah)
            .param("order", orderId)
            .param("brandOrder", brandOrderId)
            .update() == 1;
    }

    /** The sum of this order's rows of one reason, only positive or only negative ones. */
    int sum(UUID orderId, String reason, boolean positive) {
        return jdbc.sql("""
                SELECT COALESCE(sum(amount_uah), 0) FROM bonus_ledger
                WHERE order_id = :order AND reason = :reason AND (amount_uah > 0) = :positive
                """)
            .param("order", orderId)
            .param("reason", reason)
            .param("positive", positive)
            .query(Integer.class)
            .single();
    }

    List<Entry> history(UUID buyerId) {
        return jdbc.sql("""
                SELECT l.amount_uah, l.reason, o.number, l.created_at
                FROM bonus_ledger l
                LEFT JOIN orders o ON o.id = l.order_id
                WHERE l.buyer_id = :buyer
                ORDER BY l.created_at DESC, l.id
                LIMIT 200
                """)
            .param("buyer", buyerId)
            .query((rs, n) -> new Entry(rs.getInt("amount_uah"), rs.getString("reason"), rs.getString("number"),
                Timestamps.instant(rs, "created_at")))
            .list();
    }
}
