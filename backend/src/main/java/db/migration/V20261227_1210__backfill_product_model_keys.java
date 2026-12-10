package db.migration;

import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import ua.fulla.products.ModelKeys;

/**
 * One-time data migration: the 'n:' model key of every existing card (colour switching). A Java
 * migration because the colour words live in Java; Flyway runs it once, right after
 * V20261227_1200 added the column.
 */
public class V20261227_1210__backfill_product_model_keys extends BaseJavaMigration {

    @Override
    public void migrate(Context context) throws Exception {
        ModelKeys.backfill(context.getConnection());
    }
}
