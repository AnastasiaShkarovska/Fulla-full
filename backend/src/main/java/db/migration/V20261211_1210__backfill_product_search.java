package db.migration;

import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import ua.fulla.products.ProductSearchIndex;

/**
 * One-time data migration (ADR-0025): the search columns of every existing card. A Java
 * migration because the normalisation and the synonyms live in Java; Flyway runs it once, right
 * after V20261211_1200 added the columns.
 */
public class V20261211_1210__backfill_product_search extends BaseJavaMigration {

    @Override
    public void migrate(Context context) throws Exception {
        ProductSearchIndex.backfill(context.getConnection(), true);
    }
}
