package db.migration;

import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import ua.fulla.products.GenderBackfill;

/**
 * One-time data migration: every imported card gets the gender its name and product URL give
 * (GenderClassifier); hand-made cards stay unisex. A Java migration because the rules live in
 * Java; Flyway runs it once, right after V20261221_1200 added the column.
 */
public class V20261221_1210__backfill_product_gender extends BaseJavaMigration {

    @Override
    public void migrate(Context context) throws Exception {
        GenderBackfill.run(context.getConnection());
    }
}
