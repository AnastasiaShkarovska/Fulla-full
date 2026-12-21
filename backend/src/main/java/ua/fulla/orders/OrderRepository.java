package ua.fulla.orders;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import ua.fulla.orders.OrderValues.BrandOrderStatus;
import ua.fulla.orders.OrderValues.DeliveryMethod;
import ua.fulla.orders.OrderValues.PaymentMethod;
import ua.fulla.orders.OrderValues.PaymentStatus;

/**
 * SQL of {@code orders}, {@code brand_orders} and {@code order_items} (ADR-0029). Every brand
 * query filters by the session's brand (INV-07) and shows only brand orders that are paid or cash
 * on delivery: a part waiting for its card payment is not the brand's business yet. Since
 * ADR-0033 each brand order has its own payment status and reservation; {@code orders.payment_status}
 * is their summary ({@link #syncPaymentStatus}).
 */
@Repository
class OrderRepository {

    /** Brand orders a brand may see: its part is paid, cash on delivery, or refunded later. */
    private static final String VISIBLE = "bo.payment_status IN ('paid', 'cod', 'refunded')";

    record OrderRow(UUID id, String number, UUID buyerId, UUID guestToken, String firstName, String lastName,
            String phone, String email, DeliveryMethod deliveryMethod, String cityRef, String cityName,
            String warehouseRef, String warehouseName, String address, PaymentMethod paymentMethod,
            PaymentStatus paymentStatus, int totalUah, Instant reservedUntil, Instant stockReleasedAt,
            Instant createdAt, int itemsUah, int luckyDiscountUah, String promoCode, Integer promoPercent,
            int promoDiscountUah, int plusDiscountUah, int bonusSpentUah) {}

    record BrandOrderRow(UUID id, UUID orderId, UUID brandId, String brandName, String brandEmail,
            BrandOrderStatus status, int subtotalUah, String ttn, String cancelReason, Instant createdAt,
            PaymentStatus paymentStatus, int amountUah, Instant reservedUntil, Instant stockReleasedAt) {}

    /** {@code measurementsJson} … {@code leadTimeMaxDays}: an item «під мірки»; all null on a size. */
    record ItemRow(UUID brandOrderId, UUID productId, UUID variantId, String productName, String size,
            String color, String sku, String photoUrl, int unitPriceUah, int quantity,
            String measurementsJson, String measurementComment, Integer leadTimeMinDays, Integer leadTimeMaxDays) {

        ItemRow(UUID brandOrderId, UUID productId, UUID variantId, String productName, String size,
                String color, String sku, String photoUrl, int unitPriceUah, int quantity) {
            this(brandOrderId, productId, variantId, productName, size, color, sku, photoUrl, unitPriceUah, quantity,
                null, null, null, null);
        }
    }

    private static final String SELECT_ORDER = """
        SELECT id, number, buyer_id, guest_token, first_name, last_name, phone, email, delivery_method,
               city_ref, city_name, warehouse_ref, warehouse_name, address, payment_method, payment_status,
               total_uah, reserved_until, stock_released_at, created_at,
               COALESCE(items_uah, total_uah) AS items_uah, lucky_discount_uah,
               promo_code, promo_percent, promo_discount_uah, plus_discount_uah, bonus_spent_uah
        FROM orders o
        """;

    private static final String SELECT_BRAND_ORDER = """
        SELECT bo.id, bo.order_id, bo.brand_id, COALESCE(bp.name, '') AS brand_name, ba.email AS brand_email,
               bo.status, bo.subtotal_uah, bo.ttn, bo.cancel_reason, bo.created_at,
               bo.payment_status, bo.amount_uah, bo.reserved_until, bo.stock_released_at
        FROM brand_orders bo
        JOIN orders o ON o.id = bo.order_id
        JOIN brand_accounts ba ON ba.id = bo.brand_id
        LEFT JOIN brand_profiles bp ON bp.brand_id = bo.brand_id
        """;

    private final JdbcClient jdbc;

    OrderRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    long nextNumber() {
        return jdbc.sql("SELECT nextval('order_number_seq')").query(Long.class).single();
    }

    UUID insertOrder(String number, UUID buyerId, UUID guestToken, CheckoutForm.Valid form, PaymentStatus status,
            Discounts.Quote quote, Instant reservedUntil) {
        return jdbc.sql("""
                INSERT INTO orders (number, buyer_id, guest_token, first_name, last_name, phone, email,
                    delivery_method, city_ref, city_name, warehouse_ref, warehouse_name, address,
                    payment_method, payment_status, total_uah, reserved_until, items_uah, lucky_discount_uah,
                    promo_code, promo_percent, promo_discount_uah, plus_discount_uah, bonus_spent_uah)
                VALUES (:number, :buyer, :guest, :first, :last, :phone, :email, :method, :cityRef, :cityName,
                    :wRef, :wName, :address, :payMethod, :payStatus, :total, :reservedUntil, :items, :lucky,
                    CAST(:promoCode AS varchar), CAST(:promoPercent AS integer), :promo, :plus, :bonus)
                RETURNING id
                """)
            .param("number", number)
            .param("buyer", buyerId)
            .param("guest", guestToken)
            .param("first", form.firstName())
            .param("last", form.lastName())
            .param("phone", form.phone())
            .param("email", form.email())
            .param("method", OrderValues.db(form.deliveryMethod()))
            .param("cityRef", form.cityRef())
            .param("cityName", form.cityName())
            .param("wRef", form.warehouseRef())
            .param("wName", form.warehouseName())
            .param("address", form.address())
            .param("payMethod", OrderValues.db(form.paymentMethod()))
            .param("payStatus", OrderValues.db(status))
            .param("total", quote.totalUah())
            .param("reservedUntil", reservedUntil == null ? null : Timestamp.from(reservedUntil))
            .param("items", quote.itemsUah())
            .param("lucky", quote.amount(Discounts.Kind.LUCKY))
            .param("promoCode", quote.promoCode())
            .param("promoPercent", quote.promoPercent())
            .param("promo", quote.amount(Discounts.Kind.PROMO))
            .param("plus", quote.amount(Discounts.Kind.PLUS))
            .param("bonus", quote.amount(Discounts.Kind.BONUS))
            .query(UUID.class)
            .single();
    }

    /** One brand's part: its subtotal, what is paid for it, and (card) its own reservation. */
    UUID insertBrandOrder(UUID orderId, UUID brandId, int subtotalUah, int amountUah, PaymentStatus paymentStatus,
            Instant reservedUntil) {
        return jdbc.sql("""
                INSERT INTO brand_orders (order_id, brand_id, subtotal_uah, amount_uah, payment_status, reserved_until)
                VALUES (:order, :brand, :subtotal, :amount, :payStatus, :until)
                RETURNING id
                """)
            .param("order", orderId).param("brand", brandId).param("subtotal", subtotalUah)
            .param("amount", amountUah).param("payStatus", OrderValues.db(paymentStatus))
            .param("until", reservedUntil == null ? null : Timestamp.from(reservedUntil))
            .query(UUID.class).single();
    }

    Optional<BrandOrderRow> findBrandOrder(UUID id) {
        return jdbc.sql(SELECT_BRAND_ORDER + " WHERE bo.id = :id").param("id", id)
            .query(OrderRepository::brandOrder).optional();
    }

    void insertItem(UUID brandOrderId, ItemRow item) {
        jdbc.sql("""
                INSERT INTO order_items (brand_order_id, product_id, variant_id, product_name, size_label, color,
                    sku, photo_url, unit_price_uah, quantity, measurements, measurement_comment,
                    lead_time_min_days, lead_time_max_days)
                VALUES (:bo, :product, :variant, :name, :size, :color, :sku, :photo, :price, :qty,
                    CAST(:measurements AS jsonb), :comment, :leadMin, :leadMax)
                """)
            .param("measurements", item.measurementsJson())
            .param("comment", item.measurementComment())
            .param("leadMin", item.leadTimeMinDays())
            .param("leadMax", item.leadTimeMaxDays())
            .param("bo", brandOrderId)
            .param("product", item.productId())
            .param("variant", item.variantId())
            .param("name", item.productName())
            .param("size", item.size())
            .param("color", item.color() == null ? "" : item.color())
            .param("sku", item.sku())
            .param("photo", item.photoUrl() != null && item.photoUrl().length() <= 2048 ? item.photoUrl() : null)
            .param("price", item.unitPriceUah())
            .param("qty", item.quantity())
            .update();
    }

    Optional<OrderRow> findByNumber(String number) {
        return jdbc.sql(SELECT_ORDER + " WHERE number = :n").param("n", number)
            .query(OrderRepository::order).optional();
    }

    Optional<OrderRow> findById(UUID id) {
        return jdbc.sql(SELECT_ORDER + " WHERE id = :id").param("id", id).query(OrderRepository::order).optional();
    }

    /** The products of a buyer's orders, newest first: not cancelled, payment not failed or refunded. */
    List<UUID> boughtProductIds(UUID buyerId) {
        return jdbc.sql("""
                SELECT oi.product_id
                FROM orders o
                JOIN brand_orders bo ON bo.order_id = o.id
                JOIN order_items oi ON oi.brand_order_id = bo.id
                WHERE o.buyer_id = :b AND bo.status <> 'cancelled'
                  AND bo.payment_status NOT IN ('failed', 'refunded')
                GROUP BY oi.product_id
                ORDER BY max(o.created_at) DESC, oi.product_id
                LIMIT 200
                """)
            .param("b", buyerId).query(UUID.class).list();
    }

    List<OrderRow> ofBuyer(UUID buyerId) {
        return jdbc.sql(SELECT_ORDER + " WHERE buyer_id = :b ORDER BY created_at DESC LIMIT 200")
            .param("b", buyerId).query(OrderRepository::order).list();
    }

    List<BrandOrderRow> brandOrdersOf(UUID orderId) {
        return jdbc.sql(SELECT_BRAND_ORDER + " WHERE bo.order_id = :o ORDER BY brand_name, bo.id")
            .param("o", orderId).query(OrderRepository::brandOrder).list();
    }

    List<ItemRow> itemsOfOrder(UUID orderId) {
        return jdbc.sql("""
                SELECT oi.* FROM order_items oi JOIN brand_orders bo ON bo.id = oi.brand_order_id
                WHERE bo.order_id = :o ORDER BY oi.product_name, oi.size_label
                """)
            .param("o", orderId).query(OrderRepository::item).list();
    }

    List<ItemRow> itemsOfBrandOrder(UUID brandOrderId) {
        return jdbc.sql("SELECT * FROM order_items WHERE brand_order_id = :bo ORDER BY product_name, size_label")
            .param("bo", brandOrderId).query(OrderRepository::item).list();
    }

    /** Claims the release of one brand order's stock once: false = it was released already. */
    boolean claimStockRelease(UUID brandOrderId) {
        return jdbc.sql("""
                UPDATE brand_orders SET stock_released_at = now(), updated_at = now()
                WHERE id = :id AND stock_released_at IS NULL
                """)
            .param("id", brandOrderId).update() == 1;
    }

    /** A brand's part takes its stock again (a payment after the reservation): not released any more. */
    void stockTakenAgain(UUID brandOrderId) {
        jdbc.sql("UPDATE brand_orders SET stock_released_at = NULL, updated_at = now() WHERE id = :id")
            .param("id", brandOrderId).update();
    }

    record Expired(UUID brandOrderId, UUID orderId) {}

    /**
     * Brand orders whose 15 minutes are over unpaid: FAILED, stock released, in one statement
     * (a parallel run claims different rows).
     */
    List<Expired> expireReservations() {
        return jdbc.sql("""
                UPDATE brand_orders SET payment_status = 'failed', stock_released_at = now(), updated_at = now()
                WHERE payment_status = 'pending' AND reserved_until < now() AND stock_released_at IS NULL
                RETURNING id, order_id
                """)
            .query((rs, n) -> new Expired(rs.getObject("id", UUID.class), rs.getObject("order_id", UUID.class)))
            .list();
    }

    /** One conditional UPDATE of a brand order's payment status (ADR-0009); false = nothing changed. */
    boolean changePaymentStatus(UUID brandOrderId, PaymentStatus to, PaymentStatus... from) {
        String[] fromDb = java.util.Arrays.stream(from).map(OrderValues::db).toArray(String[]::new);
        return jdbc.sql("""
                UPDATE brand_orders SET payment_status = :to, updated_at = now(),
                    reserved_until = CASE WHEN :to = 'pending' THEN reserved_until ELSE NULL END
                WHERE id = :id AND payment_status = ANY(:from)
                """)
            .param("id", brandOrderId).param("to", OrderValues.db(to)).param("from", fromDb)
            .update() == 1;
    }

    /** A new card attempt of one brand's part: PENDING again, its stock held, 15 new minutes. */
    void renewReservation(UUID brandOrderId, Instant until) {
        jdbc.sql("""
                UPDATE brand_orders SET payment_status = 'pending', stock_released_at = NULL, reserved_until = :until,
                    updated_at = now()
                WHERE id = :id AND payment_status IN ('pending', 'failed')
                """)
            .param("id", brandOrderId).param("until", Timestamp.from(until)).update();
    }

    /**
     * {@code orders.payment_status} as the summary of its brand orders, in one statement: COD; else
     * PENDING while a part waits, FAILED while a part failed, PAID once every part is paid (or
     * refunded later), REFUNDED when all were refunded.
     */
    void syncPaymentStatus(UUID orderId) {
        jdbc.sql("""
                UPDATE orders o SET payment_status = s.status, updated_at = now(), reserved_until = NULL
                FROM (SELECT CASE
                        WHEN bool_or(payment_status = 'cod') THEN 'cod'
                        WHEN bool_or(payment_status = 'pending') THEN 'pending'
                        WHEN bool_or(payment_status = 'failed') THEN 'failed'
                        WHEN bool_or(payment_status = 'paid') THEN 'paid'
                        ELSE 'refunded' END AS status
                      FROM brand_orders WHERE order_id = :id) s
                WHERE o.id = :id AND o.payment_status <> s.status
                """)
            .param("id", orderId).update();
    }

    // ---------- brand cabinet ----------

    List<BrandOrderRow> visibleOfBrand(UUID brandId) {
        return jdbc.sql(SELECT_BRAND_ORDER + " WHERE bo.brand_id = :brand AND " + VISIBLE
                + " ORDER BY (bo.status = 'new') DESC, bo.created_at DESC LIMIT 500")
            .param("brand", brandId).query(OrderRepository::brandOrder).list();
    }

    Optional<BrandOrderRow> visibleBrandOrder(UUID brandId, UUID id) {
        return jdbc.sql(SELECT_BRAND_ORDER + " WHERE bo.id = :id AND bo.brand_id = :brand AND " + VISIBLE)
            .param("id", id).param("brand", brandId).query(OrderRepository::brandOrder).optional();
    }

    int itemCount(UUID brandOrderId) {
        return jdbc.sql("SELECT COALESCE(sum(quantity), 0) FROM order_items WHERE brand_order_id = :bo")
            .param("bo", brandOrderId).query(Integer.class).single();
    }

    /**
     * One status step of a brand order in one conditional UPDATE (ADR-0009): only the brand's own,
     * only a visible one, only from the allowed statuses. false = nothing changed.
     */
    boolean transition(UUID brandId, UUID id, BrandOrderStatus to, List<BrandOrderStatus> from, String ttn,
            String reason) {
        String timestamp = switch (to) {
            case CONFIRMED -> "confirmed_at";
            case SHIPPED -> "shipped_at";
            case DELIVERED -> "delivered_at";
            case CANCELLED -> "cancelled_at";
            case NEW -> throw new IllegalArgumentException("No step back to NEW");
        };
        return jdbc.sql("UPDATE brand_orders bo SET status = :to, " + timestamp + " = now(), updated_at = now(),"
                + " ttn = COALESCE(:ttn, bo.ttn), cancel_reason = COALESCE(:reason, bo.cancel_reason)"
                + " WHERE bo.id = :id AND bo.brand_id = :brand"
                + " AND bo.status = ANY(:from) AND " + VISIBLE)
            .param("to", OrderValues.db(to))
            .param("ttn", ttn)
            .param("reason", reason)
            .param("id", id)
            .param("brand", brandId)
            .param("from", from.stream().map(OrderValues::db).toArray(String[]::new))
            .update() == 1;
    }

    /** Refund of one brand's part: cancelled if not yet sent; false = it was sent (or cancelled). */
    boolean cancelIfUnsent(UUID brandOrderId, String reason) {
        return jdbc.sql("""
                UPDATE brand_orders SET status = 'cancelled', cancelled_at = now(), updated_at = now(),
                    cancel_reason = :reason
                WHERE id = :id AND status IN ('new', 'confirmed')
                """)
            .param("id", brandOrderId).param("reason", reason).update() == 1;
    }

    SalesRow sales(UUID brandId, Instant from, Instant toExclusive) {
        return jdbc.sql("""
                SELECT count(DISTINCT bo.id) AS orders,
                       COALESCE(sum(oi.quantity), 0) AS items,
                       COALESCE(sum(oi.quantity * oi.unit_price_uah), 0) AS sales,
                       COALESCE(sum(oi.quantity * oi.unit_price_uah) FILTER (WHERE bo.status = 'delivered'), 0) AS delivered
                FROM brand_orders bo
                JOIN order_items oi ON oi.brand_order_id = bo.id
                WHERE bo.brand_id = :brand AND bo.status <> 'cancelled' AND bo.payment_status IN ('paid', 'cod')
                  AND bo.created_at >= :from AND bo.created_at < :to
                """)
            .param("brand", brandId).param("from", Timestamp.from(from)).param("to", Timestamp.from(toExclusive))
            .query((rs, n) -> new SalesRow(rs.getInt("orders"), rs.getInt("items"), rs.getLong("sales"),
                rs.getLong("delivered")))
            .single();
    }

    record SalesRow(int orders, int items, long sales, long delivered) {}

    /** One month of «Статистика» (the view brand_sales_stats, ADR-0033). */
    record MonthRow(java.time.LocalDate month, int orders, int paid, int delivered, long paidUah, long clicks,
            long likes) {}

    /** The brand's months from {@code fromMonth} (the first day of a month), newest first. */
    List<MonthRow> monthlyStats(UUID brandId, java.time.LocalDate fromMonth) {
        return jdbc.sql("""
                SELECT month, orders, paid, delivered, paid_uah, clicks, likes
                FROM brand_sales_stats
                WHERE brand_id = :brand AND month >= :from
                ORDER BY month DESC
                """)
            .param("brand", brandId).param("from", fromMonth)
            .query((rs, n) -> new MonthRow(rs.getObject("month", java.time.LocalDate.class), rs.getInt("orders"),
                rs.getInt("paid"), rs.getInt("delivered"), rs.getLong("paid_uah"), rs.getLong("clicks"),
                rs.getLong("likes")))
            .list();
    }

    private static OrderRow order(ResultSet rs, int n) throws SQLException {
        return new OrderRow(
            rs.getObject("id", UUID.class),
            rs.getString("number"),
            rs.getObject("buyer_id", UUID.class),
            rs.getObject("guest_token", UUID.class),
            rs.getString("first_name"),
            rs.getString("last_name"),
            rs.getString("phone"),
            rs.getString("email"),
            OrderValues.fromDb(DeliveryMethod.class, rs.getString("delivery_method")),
            rs.getString("city_ref"),
            rs.getString("city_name"),
            rs.getString("warehouse_ref"),
            rs.getString("warehouse_name"),
            rs.getString("address"),
            OrderValues.fromDb(PaymentMethod.class, rs.getString("payment_method")),
            OrderValues.fromDb(PaymentStatus.class, rs.getString("payment_status")),
            rs.getInt("total_uah"),
            instant(rs, "reserved_until"),
            instant(rs, "stock_released_at"),
            instant(rs, "created_at"),
            rs.getInt("items_uah"),
            rs.getInt("lucky_discount_uah"),
            rs.getString("promo_code"),
            (Integer) rs.getObject("promo_percent"),
            rs.getInt("promo_discount_uah"),
            rs.getInt("plus_discount_uah"),
            rs.getInt("bonus_spent_uah"));
    }

    private static BrandOrderRow brandOrder(ResultSet rs, int n) throws SQLException {
        return new BrandOrderRow(
            rs.getObject("id", UUID.class),
            rs.getObject("order_id", UUID.class),
            rs.getObject("brand_id", UUID.class),
            rs.getString("brand_name"),
            rs.getString("brand_email"),
            OrderValues.fromDb(BrandOrderStatus.class, rs.getString("status")),
            rs.getInt("subtotal_uah"),
            rs.getString("ttn"),
            rs.getString("cancel_reason"),
            instant(rs, "created_at"),
            OrderValues.fromDb(PaymentStatus.class, rs.getString("payment_status")),
            rs.getInt("amount_uah"),
            instant(rs, "reserved_until"),
            instant(rs, "stock_released_at"));
    }

    private static ItemRow item(ResultSet rs, int n) throws SQLException {
        return new ItemRow(
            rs.getObject("brand_order_id", UUID.class),
            rs.getObject("product_id", UUID.class),
            rs.getObject("variant_id", UUID.class),
            rs.getString("product_name"),
            rs.getString("size_label"),
            rs.getString("color"),
            rs.getString("sku"),
            rs.getString("photo_url"),
            rs.getInt("unit_price_uah"),
            rs.getInt("quantity"),
            rs.getString("measurements"),
            rs.getString("measurement_comment"),
            (Integer) rs.getObject("lead_time_min_days"),
            (Integer) rs.getObject("lead_time_max_days"));
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp value = rs.getTimestamp(column);
        return value == null ? null : value.toInstant();
    }
}
