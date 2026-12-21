package ua.fulla.cart;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** SQL of {@code carts} and {@code cart_items} (ADR-0029). */
@Repository
class CartRepository {

    private final JdbcClient jdbc;

    CartRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    Optional<UUID> findByBuyer(UUID buyerId) {
        return jdbc.sql("SELECT id FROM carts WHERE buyer_id = :b").param("b", buyerId).query(UUID.class).optional();
    }

    Optional<UUID> findByGuest(UUID token) {
        return jdbc.sql("SELECT id FROM carts WHERE guest_token = :t").param("t", token).query(UUID.class).optional();
    }

    /** One cart per buyer, also with two parallel first requests (UNIQUE + ON CONFLICT). */
    UUID createForBuyer(UUID buyerId) {
        jdbc.sql("INSERT INTO carts (buyer_id) VALUES (:b) ON CONFLICT (buyer_id) DO NOTHING")
            .param("b", buyerId).update();
        return findByBuyer(buyerId).orElseThrow();
    }

    UUID createForGuest(UUID token) {
        jdbc.sql("INSERT INTO carts (guest_token) VALUES (:t) ON CONFLICT (guest_token) DO NOTHING")
            .param("t", token).update();
        return findByGuest(token).orElseThrow();
    }

    /** Moves the guest's lines into the buyer's cart (quantities add up, at most 99) and drops the guest cart. */
    void mergeInto(UUID guestCartId, UUID buyerCartId) {
        jdbc.sql("""
                INSERT INTO cart_items (cart_id, variant_id, quantity, added_at, measurements, measurement_comment)
                SELECT :buyerCart, variant_id, quantity, added_at, measurements, measurement_comment
                FROM cart_items WHERE cart_id = :guestCart
                ON CONFLICT (cart_id, variant_id)
                DO UPDATE SET quantity = LEAST(cart_items.quantity + EXCLUDED.quantity, 99),
                    measurements = COALESCE(EXCLUDED.measurements, cart_items.measurements),
                    measurement_comment = CASE WHEN EXCLUDED.measurements IS NULL
                        THEN cart_items.measurement_comment ELSE EXCLUDED.measurement_comment END
                """)
            .param("buyerCart", buyerCartId)
            .param("guestCart", guestCartId)
            .update();
        jdbc.sql("DELETE FROM carts WHERE id = :id").param("id", guestCartId).update();
    }

    /** {@code measurements} (jsonb text) and {@code comment}: a line «під мірки»; null on a size. */
    record Line(UUID variantId, int quantity, String measurements, String comment) {}

    List<Line> lines(UUID cartId) {
        return jdbc.sql("""
                SELECT variant_id, quantity, measurements::text AS measurements, measurement_comment
                FROM cart_items WHERE cart_id = :c ORDER BY added_at, variant_id
                """)
            .param("c", cartId)
            .query((rs, n) -> new Line(rs.getObject("variant_id", UUID.class), rs.getInt("quantity"),
                rs.getString("measurements"), rs.getString("measurement_comment")))
            .list();
    }

    Optional<Integer> quantity(UUID cartId, UUID variantId) {
        return jdbc.sql("SELECT quantity FROM cart_items WHERE cart_id = :c AND variant_id = :v")
            .param("c", cartId).param("v", variantId).query(Integer.class).optional();
    }

    void upsert(UUID cartId, UUID variantId, int quantity) {
        jdbc.sql("""
                INSERT INTO cart_items (cart_id, variant_id, quantity) VALUES (:c, :v, :q)
                ON CONFLICT (cart_id, variant_id) DO UPDATE SET quantity = EXCLUDED.quantity
                """)
            .param("c", cartId).param("v", variantId).param("q", quantity).update();
        touch(cartId);
    }

    /** A line «під мірки»: the quantity and the (new) measurements and comment. */
    void upsertMeasured(UUID cartId, UUID variantId, int quantity, String measurementsJson, String comment) {
        jdbc.sql("""
                INSERT INTO cart_items (cart_id, variant_id, quantity, measurements, measurement_comment)
                VALUES (:c, :v, :q, CAST(:m AS jsonb), :comment)
                ON CONFLICT (cart_id, variant_id) DO UPDATE SET quantity = EXCLUDED.quantity,
                    measurements = EXCLUDED.measurements, measurement_comment = EXCLUDED.measurement_comment
                """)
            .param("c", cartId).param("v", variantId).param("q", quantity)
            .param("m", measurementsJson).param("comment", comment).update();
        touch(cartId);
    }

    void remove(UUID cartId, Collection<UUID> variantIds) {
        if (variantIds.isEmpty()) {
            return;
        }
        jdbc.sql("DELETE FROM cart_items WHERE cart_id = :c AND variant_id = ANY(:v)")
            .param("c", cartId).param("v", variantIds.toArray(new UUID[0])).update();
        touch(cartId);
    }

    private void touch(UUID cartId) {
        jdbc.sql("UPDATE carts SET updated_at = now() WHERE id = :c").param("c", cartId).update();
    }
}
