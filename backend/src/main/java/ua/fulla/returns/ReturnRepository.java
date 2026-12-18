package ua.fulla.returns;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import ua.fulla.common.Timestamps;
import ua.fulla.returns.ReturnValues.Actor;
import ua.fulla.returns.ReturnValues.Payer;
import ua.fulla.returns.ReturnValues.PayerSetting;
import ua.fulla.returns.ReturnValues.Reason;
import ua.fulla.returns.ReturnValues.ReturnType;
import ua.fulla.returns.ReturnValues.Status;

/**
 * SQL of the returns tables (ADR-0034). Reads of the order tables are read-only joins, filtered
 * by the buyer or the brand of the session (INV-07), like reviews.ReviewRepository does.
 */
@Repository
class ReturnRepository {

    /**
     * Who may see a request: the buyer (buyer_id), the brand (brand_id) or everyone (an
     * administrator, the scheduled job). The column name is a constant, never request input.
     */
    record Scope(String column, UUID owner) {
        static final Scope ANY = new Scope(null, null);

        static Scope buyer(UUID id) {
            return new Scope("buyer_id", id);
        }

        static Scope brand(UUID id) {
            return new Scope("brand_id", id);
        }

        String sql(String alias) {
            return column == null ? "TRUE" : alias + "." + column + " = :owner";
        }
    }

    /** A brand order of the buyer, with what a request needs to know. */
    record OrderPart(UUID id, UUID orderId, String orderNumber, UUID brandId, String brandName, String status,
            Instant deliveredAt, String paymentMethod, int amountUah, int subtotalUah) {}

    /** A bought line and how many of it are already in counted requests. */
    record OrderLine(UUID id, UUID productId, UUID variantId, String productName, String size, String color,
            String photoUrl, int unitPriceUah, int quantity, int claimed) {

        int returnable() {
            return Math.max(0, quantity - claimed);
        }
    }

    record NewLine(UUID orderItemId, int quantity, int unitPriceUah, UUID exchangeVariantId) {}

    record ReturnRow(UUID id, UUID brandOrderId, UUID orderId, UUID buyerId, UUID brandId, ReturnType type,
            Reason reason, String comment, Status status, Payer shippingPayer, String paymentMethod,
            int refundAmountUah, String rejectReason, String disputeComment, String adminComment, String backTtn,
            String exchangeTtn, Instant createdAt, Instant updatedAt, String orderNumber, String brandName,
            Instant deliveredAt) {}

    record LineRow(UUID orderItemId, String productName, String size, String color, String photoUrl,
            int unitPriceUah, int quantity, UUID exchangeVariantId, String exchangeSize, String exchangeColor) {}

    record HistoryRow(Status from, Status to, Actor actor, String note, Instant at) {}

    record RefundRow(int amountUah, String result, String response, Instant at) {}

    record SummaryRow(UUID id, Status status, ReturnType type, Reason reason, String orderNumber, String brandName,
            int itemsCount, int refundAmountUah, String paymentMethod, Instant createdAt, Instant updatedAt) {}

    /**
     * Requests whose lines still count against what was bought: everything except the cancelled
     * ones and the ones closed without a refund or an exchange (a dispute the buyer lost).
     */
    private static final String COUNTED = """
        r.status <> 'cancelled' AND NOT (r.status = 'closed' AND r.refunded_at IS NULL
            AND r.exchange_shipped_at IS NULL)
        """;

    private static final String ROW_COLUMNS = """
        r.id, r.brand_order_id, r.order_id, r.buyer_id, r.brand_id, r.type, r.reason, r.comment, r.status,
        r.shipping_payer, r.payment_method, r.refund_amount_uah, r.reject_reason, r.dispute_comment,
        r.admin_comment, r.back_ttn, r.exchange_ttn, r.created_at, r.updated_at, o.number,
        COALESCE(bp.name, '') AS brand_name, bo.delivered_at
        """;

    private static final String ROW_FROM = """
        FROM return_requests r
        JOIN brand_orders bo ON bo.id = r.brand_order_id
        JOIN orders o ON o.id = r.order_id
        LEFT JOIN brand_profiles bp ON bp.brand_id = r.brand_id
        """;

    private final JdbcClient jdbc;

    ReturnRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // ---------- the order side (read only) ----------

    Optional<OrderPart> buyerOrderPart(UUID buyerId, UUID brandOrderId) {
        return jdbc.sql("""
                SELECT bo.id, bo.order_id, o.number, bo.brand_id, COALESCE(bp.name, '') AS brand_name, bo.status,
                       bo.delivered_at, o.payment_method, bo.amount_uah, bo.subtotal_uah
                FROM brand_orders bo
                JOIN orders o ON o.id = bo.order_id
                LEFT JOIN brand_profiles bp ON bp.brand_id = bo.brand_id
                WHERE bo.id = :bo AND o.buyer_id = :buyer
                """)
            .param("bo", brandOrderId).param("buyer", buyerId)
            .query((rs, n) -> new OrderPart(rs.getObject("id", UUID.class), rs.getObject("order_id", UUID.class),
                rs.getString("number"), rs.getObject("brand_id", UUID.class), rs.getString("brand_name"),
                rs.getString("status"), Timestamps.instant(rs, "delivered_at"), rs.getString("payment_method"),
                rs.getInt("amount_uah"), rs.getInt("subtotal_uah")))
            .optional();
    }

    List<OrderLine> orderLines(UUID brandOrderId) {
        return jdbc.sql("""
                SELECT oi.id, oi.product_id, oi.variant_id, oi.product_name, oi.size_label, oi.color, oi.photo_url,
                       oi.unit_price_uah, oi.quantity,
                       COALESCE((SELECT sum(ri.quantity) FROM return_items ri
                                 JOIN return_requests r ON r.id = ri.return_id
                                 WHERE ri.order_item_id = oi.id AND %s), 0) AS claimed
                FROM order_items oi
                WHERE oi.brand_order_id = :bo
                ORDER BY oi.product_name, oi.size_label, oi.id
                """.formatted(COUNTED))
            .param("bo", brandOrderId)
            .query((rs, n) -> new OrderLine(rs.getObject("id", UUID.class), rs.getObject("product_id", UUID.class),
                rs.getObject("variant_id", UUID.class), rs.getString("product_name"), rs.getString("size_label"),
                rs.getString("color"), rs.getString("photo_url"), rs.getInt("unit_price_uah"), rs.getInt("quantity"),
                rs.getInt("claimed")))
            .list();
    }

    /**
     * Serializes the new requests of one brand order until the end of the transaction, so two
     * parallel requests can't both claim the last item (a transaction-scoped advisory lock: the
     * order rows themselves are not touched).
     */
    void lockBrandOrder(UUID brandOrderId) {
        jdbc.sql("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))")
            .param("key", "return:" + brandOrderId)
            .query((rs, n) -> 1).single();
    }

    // ---------- letters ----------

    java.util.Optional<ReturnMailer.Contacts> contacts(UUID returnId) {
        return jdbc.sql("""
                SELECT o.email AS buyer_email, ba.email AS brand_email, o.number, COALESCE(bp.name, '') AS brand_name,
                       r.type
                FROM return_requests r
                JOIN orders o ON o.id = r.order_id
                JOIN brand_accounts ba ON ba.id = r.brand_id
                LEFT JOIN brand_profiles bp ON bp.brand_id = r.brand_id
                WHERE r.id = :id
                """)
            .param("id", returnId)
            .query((rs, n) -> new ReturnMailer.Contacts(rs.getString("buyer_email"), rs.getString("brand_email"),
                rs.getString("number"), rs.getString("brand_name"),
                ReturnValues.fromDb(ReturnType.class, rs.getString("type"))))
            .optional();
    }

    // ---------- settings ----------

    /** Where the buyer sends the item back (all four fields or none). */
    record Address(String recipient, String phone, String city, String warehouse) {}

    record SettingsRow(PayerSetting payer, Address address) {}

    Optional<SettingsRow> settings(UUID brandId) {
        return jdbc.sql("""
                SELECT return_shipping_payer, return_recipient, return_phone, return_city, return_warehouse
                FROM brand_return_settings WHERE brand_id = :brand
                """)
            .param("brand", brandId)
            .query((rs, n) -> new SettingsRow(ReturnValues.fromDb(PayerSetting.class, rs.getString(1)),
                rs.getString("return_recipient") == null ? null : new Address(rs.getString("return_recipient"),
                    rs.getString("return_phone"), rs.getString("return_city"), rs.getString("return_warehouse"))))
            .optional();
    }

    void saveSettings(UUID brandId, PayerSetting setting, Address address) {
        jdbc.sql("""
                INSERT INTO brand_return_settings (brand_id, return_shipping_payer, return_recipient, return_phone,
                                                   return_city, return_warehouse)
                VALUES (:brand, :payer, :recipient, :phone, :city, :warehouse)
                ON CONFLICT (brand_id) DO UPDATE SET return_shipping_payer = EXCLUDED.return_shipping_payer,
                    return_recipient = EXCLUDED.return_recipient, return_phone = EXCLUDED.return_phone,
                    return_city = EXCLUDED.return_city, return_warehouse = EXCLUDED.return_warehouse,
                    updated_at = now()
                """)
            .param("brand", brandId).param("payer", ReturnValues.db(setting))
            .param("recipient", address == null ? null : address.recipient())
            .param("phone", address == null ? null : address.phone())
            .param("city", address == null ? null : address.city())
            .param("warehouse", address == null ? null : address.warehouse())
            .update();
    }

    /** A brand order of the buyer that can still get a request: delivered, in its window, an item left. */
    record Eligible(UUID brandOrderId, String orderNumber, String brandName, Instant deliveredAt, int returnable) {}

    List<Eligible> eligible(UUID buyerId, int windowDays) {
        return jdbc.sql("""
                SELECT bo.id, o.number, COALESCE(bp.name, '') AS brand_name, bo.delivered_at,
                       (SELECT COALESCE(sum(GREATEST(0, oi.quantity - COALESCE((
                            SELECT sum(ri.quantity) FROM return_items ri
                            JOIN return_requests r ON r.id = ri.return_id
                            WHERE ri.order_item_id = oi.id AND %s), 0))), 0)
                        FROM order_items oi WHERE oi.brand_order_id = bo.id) AS returnable
                FROM brand_orders bo
                JOIN orders o ON o.id = bo.order_id
                LEFT JOIN brand_profiles bp ON bp.brand_id = bo.brand_id
                WHERE o.buyer_id = :buyer AND bo.status = 'delivered'
                  AND bo.delivered_at > now() - make_interval(days => :days)
                ORDER BY bo.delivered_at DESC
                """.formatted(COUNTED))
            .param("buyer", buyerId).param("days", windowDays)
            .query((rs, n) -> new Eligible(rs.getObject("id", UUID.class), rs.getString("number"),
                rs.getString("brand_name"), Timestamps.instant(rs, "delivered_at"), rs.getInt("returnable")))
            .list().stream().filter(e -> e.returnable() > 0).toList();
    }

    // ---------- writes ----------

    UUID insert(OrderPart part, UUID buyerId, ReturnType type, Reason reason, String comment, Payer payer,
            int refundAmountUah) {
        return jdbc.sql("""
                INSERT INTO return_requests (brand_order_id, order_id, buyer_id, brand_id, type, reason, comment,
                                             shipping_payer, payment_method, refund_amount_uah)
                VALUES (:bo, :order, :buyer, :brand, :type, :reason, :comment, :payer, :method, :refund)
                RETURNING id
                """)
            .param("bo", part.id()).param("order", part.orderId()).param("buyer", buyerId)
            .param("brand", part.brandId()).param("type", ReturnValues.db(type))
            .param("reason", ReturnValues.db(reason)).param("comment", comment)
            .param("payer", ReturnValues.db(payer)).param("method", part.paymentMethod())
            .param("refund", refundAmountUah)
            .query(UUID.class).single();
    }

    void insertLine(UUID returnId, NewLine line) {
        jdbc.sql("""
                INSERT INTO return_items (return_id, order_item_id, quantity, unit_price_uah, exchange_variant_id)
                VALUES (:r, :item, :qty, :price, :variant)
                """)
            .param("r", returnId).param("item", line.orderItemId()).param("qty", line.quantity())
            .param("price", line.unitPriceUah()).param("variant", line.exchangeVariantId())
            .update();
    }

    void insertPhoto(UUID returnId, UUID imageId, int position) {
        jdbc.sql("INSERT INTO return_photos (return_id, image_id, position) VALUES (:r, :image, :pos)")
            .param("r", returnId).param("image", imageId).param("pos", position)
            .update();
    }

    void history(UUID returnId, Status from, Status to, Actor actor, UUID actorId, String note) {
        jdbc.sql("""
                INSERT INTO return_status_history (return_id, from_status, to_status, actor_type, actor_id, note)
                VALUES (:r, :from, :to, :actor, :actorId, :note)
                """)
            .param("r", returnId).param("from", from == null ? null : ReturnValues.db(from))
            .param("to", ReturnValues.db(to)).param("actor", ReturnValues.db(actor))
            .param("actorId", actor == Actor.SYSTEM ? null : actorId).param("note", note)
            .update();
    }

    /**
     * One conditional UPDATE (ADR-0009): the request moves to {@code to} only from {@code from}
     * and only within the scope; {@code set} adds columns (names are constants of ReturnService).
     * false = nothing changed (unknown, out of scope, or another state).
     */
    boolean transition(UUID id, Scope scope, Status from, Status to, Map<String, Object> set) {
        StringBuilder sql = new StringBuilder(
            "UPDATE return_requests r SET status = :to, status_changed_at = now(), updated_at = now()");
        for (String column : set.keySet()) {
            sql.append(", ").append(column).append(" = :").append(column);
        }
        sql.append(" WHERE r.id = :id AND r.status = :from AND ").append(scope.sql("r"));
        var spec = jdbc.sql(sql.toString())
            .param("id", id).param("from", ReturnValues.db(from)).param("to", ReturnValues.db(to));
        if (scope.owner() != null) {
            spec = spec.param("owner", scope.owner());
        }
        for (Map.Entry<String, Object> entry : set.entrySet()) {
            spec = spec.param(entry.getKey(), entry.getValue());
        }
        return spec.update() == 1;
    }

    void insertRefund(UUID returnId, UUID paymentId, int amountUah, String result, String response) {
        jdbc.sql("""
                INSERT INTO return_refunds (return_id, payment_id, amount_uah, result, response)
                VALUES (:r, :payment, :amount, :result, :response)
                """)
            .param("r", returnId).param("payment", paymentId).param("amount", amountUah)
            .param("result", result)
            .param("response", response == null ? null : response.length() > 4000 ? response.substring(0, 4000)
                : response)
            .update();
    }

    /**
     * The deadlines job: every request in {@code from} whose state is older than {@code days}
     * moves to {@code to}; returns their IDs (for the history rows of the same transaction).
     */
    List<UUID> moveOverdue(Status from, Status to, int days) {
        return jdbc.sql("""
                UPDATE return_requests SET status = :to, status_changed_at = now(), updated_at = now()
                WHERE status = :from AND status_changed_at < now() - make_interval(days => :days)
                RETURNING id
                """)
            .param("from", ReturnValues.db(from)).param("to", ReturnValues.db(to)).param("days", days)
            .query(UUID.class).list();
    }

    // ---------- reads ----------

    Optional<ReturnRow> find(UUID id, Scope scope) {
        var spec = jdbc.sql("SELECT " + ROW_COLUMNS + ROW_FROM + " WHERE r.id = :id AND " + scope.sql("r"))
            .param("id", id);
        if (scope.owner() != null) {
            spec = spec.param("owner", scope.owner());
        }
        return spec.query(ReturnRepository::row).optional();
    }

    List<SummaryRow> list(Scope scope, Status status) {
        var spec = jdbc.sql("""
                SELECT r.id, r.status, r.type, r.reason, o.number, COALESCE(bp.name, '') AS brand_name,
                       (SELECT COALESCE(sum(ri.quantity), 0) FROM return_items ri WHERE ri.return_id = r.id)
                           AS items_count,
                       r.refund_amount_uah, r.payment_method, r.created_at, r.updated_at
                FROM return_requests r
                JOIN orders o ON o.id = r.order_id
                LEFT JOIN brand_profiles bp ON bp.brand_id = r.brand_id
                WHERE %s AND (CAST(:status AS varchar) IS NULL OR r.status = :status)
                ORDER BY r.created_at DESC
                LIMIT 500
                """.formatted(scope.sql("r")))
            .param("status", status == null ? null : ReturnValues.db(status));
        if (scope.owner() != null) {
            spec = spec.param("owner", scope.owner());
        }
        return spec.query((rs, n) -> new SummaryRow(rs.getObject("id", UUID.class),
                ReturnValues.fromDb(Status.class, rs.getString("status")),
                ReturnValues.fromDb(ReturnType.class, rs.getString("type")),
                ReturnValues.fromDb(Reason.class, rs.getString("reason")), rs.getString("number"),
                rs.getString("brand_name"), rs.getInt("items_count"), rs.getInt("refund_amount_uah"),
                rs.getString("payment_method"), Timestamps.instant(rs, "created_at"),
                Timestamps.instant(rs, "updated_at")))
            .list();
    }

    List<LineRow> lines(UUID returnId) {
        return jdbc.sql("""
                SELECT ri.order_item_id, oi.product_name, oi.size_label, oi.color, oi.photo_url, ri.unit_price_uah,
                       ri.quantity, ri.exchange_variant_id, pv.size_label AS exchange_size, pv.color AS exchange_color
                FROM return_items ri
                JOIN order_items oi ON oi.id = ri.order_item_id
                LEFT JOIN product_variants pv ON pv.id = ri.exchange_variant_id
                WHERE ri.return_id = :r
                ORDER BY oi.product_name, oi.size_label, ri.id
                """)
            .param("r", returnId)
            .query((rs, n) -> new LineRow(rs.getObject("order_item_id", UUID.class), rs.getString("product_name"),
                rs.getString("size_label"), rs.getString("color"), rs.getString("photo_url"),
                rs.getInt("unit_price_uah"), rs.getInt("quantity"), rs.getObject("exchange_variant_id", UUID.class),
                rs.getString("exchange_size"), rs.getString("exchange_color")))
            .list();
    }

    /** The lines of many requests at once (the list cards): request id → its lines. */
    Map<UUID, List<LineRow>> linesOf(List<UUID> returnIds) {
        if (returnIds.isEmpty()) {
            return Map.of();
        }
        Map<UUID, List<LineRow>> byReturn = new LinkedHashMap<>();
        jdbc.sql("""
                SELECT ri.return_id, ri.order_item_id, oi.product_name, oi.size_label, oi.color, oi.photo_url,
                       ri.unit_price_uah, ri.quantity, ri.exchange_variant_id, pv.size_label AS exchange_size,
                       pv.color AS exchange_color
                FROM return_items ri
                JOIN order_items oi ON oi.id = ri.order_item_id
                LEFT JOIN product_variants pv ON pv.id = ri.exchange_variant_id
                WHERE ri.return_id = ANY(:ids)
                ORDER BY oi.product_name, oi.size_label, ri.id
                """)
            .param("ids", returnIds.toArray(UUID[]::new))
            .query((rs, n) -> {
                byReturn.computeIfAbsent(rs.getObject("return_id", UUID.class), k -> new ArrayList<>())
                    .add(new LineRow(rs.getObject("order_item_id", UUID.class), rs.getString("product_name"),
                        rs.getString("size_label"), rs.getString("color"), rs.getString("photo_url"),
                        rs.getInt("unit_price_uah"), rs.getInt("quantity"),
                        rs.getObject("exchange_variant_id", UUID.class), rs.getString("exchange_size"),
                        rs.getString("exchange_color")));
                return null;
            })
            .list();
        return byReturn;
    }

    /** The exchange lines of a request: variant → quantity (to take or give back stock). */
    Map<UUID, Integer> exchangeQuantities(UUID returnId) {
        return lines(returnId).stream().filter(line -> line.exchangeVariantId() != null)
            .collect(Collectors.toMap(LineRow::exchangeVariantId, LineRow::quantity, Integer::sum,
                LinkedHashMap::new));
    }

    List<UUID> photos(UUID returnId) {
        return jdbc.sql("SELECT image_id FROM return_photos WHERE return_id = :r ORDER BY position")
            .param("r", returnId).query(UUID.class).list();
    }

    boolean hasPhoto(UUID returnId, UUID imageId) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM return_photos WHERE return_id = :r AND image_id = :image)")
            .param("r", returnId).param("image", imageId).query(Boolean.class).single();
    }

    List<HistoryRow> history(UUID returnId) {
        return jdbc.sql("""
                SELECT from_status, to_status, actor_type, note, created_at
                FROM return_status_history WHERE return_id = :r ORDER BY created_at, id
                """)
            .param("r", returnId)
            .query((rs, n) -> new HistoryRow(ReturnValues.fromDb(Status.class, rs.getString("from_status")),
                ReturnValues.fromDb(Status.class, rs.getString("to_status")),
                ReturnValues.fromDb(Actor.class, rs.getString("actor_type")), rs.getString("note"),
                Timestamps.instant(rs, "created_at")))
            .list();
    }

    List<RefundRow> refunds(UUID returnId) {
        return jdbc.sql("""
                SELECT amount_uah, result, response, created_at
                FROM return_refunds WHERE return_id = :r ORDER BY created_at, id
                """)
            .param("r", returnId)
            .query((rs, n) -> new RefundRow(rs.getInt("amount_uah"), rs.getString("result"),
                rs.getString("response"), Timestamps.instant(rs, "created_at")))
            .list();
    }

    private static ReturnRow row(ResultSet rs, int rowNum) throws SQLException {
        return new ReturnRow(rs.getObject("id", UUID.class), rs.getObject("brand_order_id", UUID.class),
            rs.getObject("order_id", UUID.class), rs.getObject("buyer_id", UUID.class),
            rs.getObject("brand_id", UUID.class), ReturnValues.fromDb(ReturnType.class, rs.getString("type")),
            ReturnValues.fromDb(Reason.class, rs.getString("reason")), rs.getString("comment"),
            ReturnValues.fromDb(Status.class, rs.getString("status")),
            ReturnValues.fromDb(Payer.class, rs.getString("shipping_payer")), rs.getString("payment_method"),
            rs.getInt("refund_amount_uah"), rs.getString("reject_reason"), rs.getString("dispute_comment"),
            rs.getString("admin_comment"), rs.getString("back_ttn"), rs.getString("exchange_ttn"),
            Timestamps.instant(rs, "created_at"), Timestamps.instant(rs, "updated_at"), rs.getString("number"),
            rs.getString("brand_name"), Timestamps.instant(rs, "delivered_at"));
    }
}
