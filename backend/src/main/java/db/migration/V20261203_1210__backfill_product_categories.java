package db.migration;

import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import ua.fulla.products.CategoryBackfill;

/**
 * One-time data migration (ADR-0019): every existing card gets the category its name gives
 * (CategoryClassifier). A Java migration because the rules live in Java, not in SQL; Flyway runs
 * it once, right after V20261203_1200 added the column, in the same transaction.
 */
public class V20261203_1210__backfill_product_categories extends BaseJavaMigration {

    @Override
    public void migrate(Context context) throws Exception {
        CategoryBackfill.run(context.getConnection());
    }
}
