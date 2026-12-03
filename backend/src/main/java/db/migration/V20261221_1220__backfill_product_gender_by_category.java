package db.migration;

import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import ua.fulla.products.GenderBackfill;

/**
 * The gender backfill again, now that GenderClassifier also reads the category: an imported card
 * in dresses or skirts whose name says nothing about gender (the category came from the source's
 * data) is women's. Only changes unisex imported cards to women's or men's; never a manual one.
 */
public class V20261221_1220__backfill_product_gender_by_category extends BaseJavaMigration {

    @Override
    public void migrate(Context context) throws Exception {
        GenderBackfill.run(context.getConnection());
    }
}
