package ua.fulla.products;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.EnumMap;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Fills {@code products.category} from the card name for every card whose category the brand
 * did not choose by hand (ADR-0019). Used once, by the Flyway migration V20261203_1210; plain
 * JDBC because it runs inside Flyway, before the Spring context exists.
 */
public final class CategoryBackfill {

    private static final Logger log = LoggerFactory.getLogger(CategoryBackfill.class);

    private CategoryBackfill() {}

    /** Returns how many cards (all of them, manual ones included) are in each category afterwards. */
    public static Map<ProductCategory, Integer> run(Connection connection) throws SQLException {
        Map<ProductCategory, Integer> counts = new EnumMap<>(ProductCategory.class);
        try (PreparedStatement select = connection.prepareStatement(
                 "SELECT id, name, category, category_set_manually FROM products");
             PreparedStatement update = connection.prepareStatement(
                 "UPDATE products SET category = ? WHERE id = ? AND NOT category_set_manually");
             ResultSet rows = select.executeQuery()) {
            while (rows.next()) {
                ProductCategory category = rows.getBoolean("category_set_manually")
                    ? ProductCategory.fromColumn(rows.getString("category"))
                    : CategoryClassifier.classifyName(rows.getString("name"));
                if (!category.key().equals(rows.getString("category"))) {
                    update.setString(1, category.key());
                    update.setObject(2, rows.getObject("id", UUID.class));
                    update.addBatch();
                }
                counts.merge(category, 1, Integer::sum);
            }
            update.executeBatch();
        }
        log.info("Product categories after the backfill: {}", counts);
        return counts;
    }
}
