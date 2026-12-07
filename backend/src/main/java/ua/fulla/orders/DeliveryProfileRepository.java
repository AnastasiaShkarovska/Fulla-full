package ua.fulla.orders;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import ua.fulla.orders.OrderValues.DeliveryMethod;

/** buyer_delivery_profile: one row per buyer, always read and written by the session's buyer. */
@Repository
class DeliveryProfileRepository {

    private static final String COLUMNS = """
        first_name, last_name, phone, delivery_method, city_ref, city_name, warehouse_ref, warehouse_name,
        address, updated_at""";

    private final JdbcClient jdbc;

    DeliveryProfileRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    Optional<DeliveryProfile> find(UUID buyerId) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM buyer_delivery_profile WHERE buyer_id = :buyer")
            .param("buyer", buyerId)
            .query(DeliveryProfileRepository::map)
            .optional();
    }

    /** Creates the buyer's profile or replaces it: one statement, no read before. */
    DeliveryProfile save(UUID buyerId, DeliveryProfile.Values values) {
        return jdbc.sql("""
                INSERT INTO buyer_delivery_profile (buyer_id, first_name, last_name, phone, delivery_method,
                    city_ref, city_name, warehouse_ref, warehouse_name, address, updated_at)
                VALUES (:buyer, :first, :last, :phone, :method, :cityRef, :cityName, :warehouseRef,
                    :warehouseName, :address, now())
                ON CONFLICT (buyer_id) DO UPDATE SET
                    first_name = EXCLUDED.first_name,
                    last_name = EXCLUDED.last_name,
                    phone = EXCLUDED.phone,
                    delivery_method = EXCLUDED.delivery_method,
                    city_ref = EXCLUDED.city_ref,
                    city_name = EXCLUDED.city_name,
                    warehouse_ref = EXCLUDED.warehouse_ref,
                    warehouse_name = EXCLUDED.warehouse_name,
                    address = EXCLUDED.address,
                    updated_at = now()
                RETURNING """ + " " + COLUMNS)
            .param("buyer", buyerId)
            .param("first", values.firstName())
            .param("last", values.lastName())
            .param("phone", values.phone())
            .param("method", OrderValues.db(values.deliveryMethod()))
            .param("cityRef", values.cityRef())
            .param("cityName", values.cityName())
            .param("warehouseRef", values.warehouseRef())
            .param("warehouseName", values.warehouseName())
            .param("address", values.address())
            .query(DeliveryProfileRepository::map)
            .single();
    }

    private static DeliveryProfile map(ResultSet rs, int row) throws SQLException {
        return new DeliveryProfile(
            rs.getString("first_name"),
            rs.getString("last_name"),
            rs.getString("phone"),
            OrderValues.fromDb(DeliveryMethod.class, rs.getString("delivery_method")),
            rs.getString("city_ref"),
            rs.getString("city_name"),
            rs.getString("warehouse_ref"),
            rs.getString("warehouse_name"),
            rs.getString("address"),
            rs.getTimestamp("updated_at").toInstant());
    }
}
