package ua.fulla.products;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Fills {@code products.gender} of every imported card (demo sources, the brand's site, its CSV
 * file) from its name and product URL. Hand-made cards keep 'unisex' until the brand chooses.
 * Used once, by the Flyway migration V20261221_1210; plain JDBC because it runs inside Flyway,
 * before the Spring context exists.
 */
public final class GenderBackfill {

    private static final Logger log = LoggerFactory.getLogger(GenderBackfill.class);

    private GenderBackfill() {}

    /**
     * Every imported card that the brand did not set by hand, again with today's rules
     * (GenderClassifier#reclassify): the stored gender must agree with the card's URL, name and
     * description. Logs each change from women's to men's or unisex. Returns how many changed.
     */
    public static int recompute(Connection connection) throws SQLException {
        int changed = 0;
        try (PreparedStatement select = connection.prepareStatement("""
                 SELECT id, name, product_url, description, category, gender FROM products
                 WHERE (source_id IS NOT NULL OR import_kind IS NOT NULL) AND NOT gender_set_manually
                 """);
             PreparedStatement update = connection.prepareStatement(
                 "UPDATE products SET gender = ?, updated_at = now() WHERE id = ?");
             ResultSet rows = select.executeQuery()) {
            while (rows.next()) {
                ProductGender stored = ProductGender.fromColumn(rows.getString("gender"));
                ProductGender gender = GenderClassifier.reclassify(stored, rows.getString("product_url"),
                    rows.getString("name"), rows.getString("description"),
                    ProductCategory.fromKey(rows.getString("category")).orElse(null));
                if (gender != stored) {
                    update.setString(1, gender.key());
                    update.setObject(2, rows.getObject("id", UUID.class));
                    update.addBatch();
                    changed++;
                    log.info("Product gender {} → {}: {}", stored, gender, rows.getString("name"));
                }
            }
            update.executeBatch();
        }
        log.info("Product gender recompute: {} imported cards changed", changed);
        return changed;
    }

    /** Returns how many cards were changed. */
    public static int run(Connection connection) throws SQLException {
        int changed = 0;
        try (PreparedStatement select = connection.prepareStatement("""
                 SELECT id, name, product_url, category FROM products
                 WHERE (source_id IS NOT NULL OR import_kind IS NOT NULL) AND NOT gender_set_manually
                 """);
             PreparedStatement update = connection.prepareStatement(
                 "UPDATE products SET gender = ? WHERE id = ?");
             ResultSet rows = select.executeQuery()) {
            while (rows.next()) {
                ProductGender gender = GenderClassifier.classify(null, rows.getString("product_url"),
                    rows.getString("name"), ProductCategory.fromKey(rows.getString("category")).orElse(null));
                if (gender != ProductGender.UNISEX) {
                    update.setString(1, gender.key());
                    update.setObject(2, rows.getObject("id", UUID.class));
                    update.addBatch();
                    changed++;
                }
            }
            update.executeBatch();
        }
        log.info("Product gender backfill: {} imported cards are women's or men's", changed);
        return changed;
    }
}
