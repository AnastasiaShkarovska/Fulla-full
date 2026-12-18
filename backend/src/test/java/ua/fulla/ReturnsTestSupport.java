package ua.fulla;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ua.fulla.common.SessionAccount;
import ua.fulla.common.SessionAccount.AccountType;

/**
 * Test data of returns (ADR-0034): a delivered (or not yet delivered) brand order of a buyer,
 * written straight into the order tables, with its card payment.
 */
public final class ReturnsTestSupport {

    private ReturnsTestSupport() {}

    /** The bytes of a PNG as far as the magic-bytes check reads them. */
    public static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 13, 10, 26, 10, 0, 0, 0, 13, 'I', 'H', 'D', 'R'};

    /** One bought line: a variant, how many, at what price. */
    public record Bought(UUID productId, UUID variantId, String name, String size, int unitPriceUah, int quantity) {}

    /** The rows written: {@code paymentId} null for cash on delivery. */
    public record Delivered(UUID orderId, UUID brandOrderId, String number, List<UUID> itemIds, UUID paymentId) {}

    public static Delivered delivered(JdbcClient jdbc, UUID buyerId, UUID brandId, String paymentMethod,
            int daysAgo, Bought... lines) {
        return order(jdbc, buyerId, brandId, paymentMethod, "delivered", daysAgo, null, "liqpay", lines);
    }

    /**
     * @param status           the brand order's status ({@code delivered}, {@code shipped}, …)
     * @param paidUah          what the brand order was paid (after discounts); null = its subtotal
     * @param provider         the provider of the card payment ({@code liqpay} or {@code fake})
     */
    public static Delivered order(JdbcClient jdbc, UUID buyerId, UUID brandId, String paymentMethod, String status,
            int daysAgo, Integer paidUah, String provider, Bought... lines) {
        int subtotal = 0;
        for (Bought line : lines) {
            subtotal += line.unitPriceUah() * line.quantity();
        }
        int paid = paidUah == null ? subtotal : paidUah;
        boolean card = "card".equals(paymentMethod);
        String number = "FUL-2026-" + (100000 + ThreadLocalRandom.current().nextInt(900000))
            + ThreadLocalRandom.current().nextInt(1000);
        UUID orderId = jdbc.sql("""
                INSERT INTO orders (number, buyer_id, first_name, last_name, phone, email, delivery_method, city_ref,
                                    city_name, warehouse_ref, warehouse_name, payment_method, payment_status,
                                    total_uah, items_uah)
                VALUES (:number, :buyer, 'Софія', 'Коваль', '+380501234567', 'buyer@example.com', 'np_warehouse',
                        'city-1', 'Київ', 'wh-1', 'Відділення №1', :method, :paymentStatus, :total, :total)
                RETURNING id
                """)
            .param("number", number).param("buyer", buyerId).param("method", paymentMethod)
            .param("paymentStatus", card ? "paid" : "cod").param("total", paid)
            .query(UUID.class).single();
        boolean sent = List.of("shipped", "delivered").contains(status);
        UUID brandOrderId = jdbc.sql("""
                INSERT INTO brand_orders (order_id, brand_id, status, subtotal_uah, ttn, shipped_at, delivered_at,
                                          payment_status, amount_uah)
                VALUES (:order, :brand, :status, :subtotal, :ttn,
                        CASE WHEN :sent THEN now() - make_interval(days => :days + 2) END,
                        CASE WHEN :status = 'delivered' THEN now() - make_interval(days => :days) END,
                        :paymentStatus, :paid)
                RETURNING id
                """)
            .param("order", orderId).param("brand", brandId).param("status", status).param("subtotal", subtotal)
            .param("ttn", sent ? "20450000000001" : null).param("sent", sent).param("days", daysAgo)
            .param("paymentStatus", card ? "paid" : "cod").param("paid", paid)
            .query(UUID.class).single();
        List<UUID> items = new ArrayList<>();
        for (Bought line : lines) {
            items.add(jdbc.sql("""
                    INSERT INTO order_items (brand_order_id, product_id, variant_id, product_name, size_label,
                                             unit_price_uah, quantity)
                    VALUES (:bo, :product, :variant, :name, :size, :price, :qty)
                    RETURNING id
                    """)
                .param("bo", brandOrderId).param("product", line.productId()).param("variant", line.variantId())
                .param("name", line.name()).param("size", line.size()).param("price", line.unitPriceUah())
                .param("qty", line.quantity())
                .query(UUID.class).single());
        }
        UUID paymentId = null;
        if (card) {
            paymentId = jdbc.sql("""
                    INSERT INTO payments (order_id, brand_order_id, brand_id, provider, status, amount_uah)
                    VALUES (:order, :bo, :brand, :provider, 'paid', :paid)
                    RETURNING id
                    """)
                .param("order", orderId).param("bo", brandOrderId).param("brand", brandId)
                .param("provider", provider).param("paid", paid)
                .query(UUID.class).single();
        }
        return new Delivered(orderId, brandOrderId, number, items, paymentId);
    }

    public static RequestPostProcessor asAdmin(UUID adminId) {
        var account = new SessionAccount(AccountType.ADMIN, adminId, "admin@example.com");
        return authentication(UsernamePasswordAuthenticationToken.authenticated(
            account, null, List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))));
    }

    public static UUID admin(JdbcClient jdbc) {
        return jdbc.sql("INSERT INTO admin_accounts (email, password_hash) VALUES (:email, 'x') RETURNING id")
            .param("email", "admin-" + UUID.randomUUID() + "@example.com").query(UUID.class).single();
    }

    /** A request's state as the database has it (lower case). */
    public static String status(JdbcClient jdbc, UUID returnId) {
        return jdbc.sql("SELECT status FROM return_requests WHERE id = :id").param("id", returnId)
            .query(String.class).single();
    }

    /** Moves a request's last change into the past (for the deadlines job). */
    public static void age(JdbcClient jdbc, UUID returnId, int days) {
        jdbc.sql("""
                UPDATE return_requests SET status_changed_at = now() - make_interval(days => :days)
                WHERE id = :id
                """)
            .param("id", returnId).param("days", days).update();
    }
}
