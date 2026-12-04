package db.migration;

import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import ua.fulla.products.GenderBackfill;

/**
 * One-time recompute of every imported card's gender with the strict rules: «Жіноче» and
 * «Чоловіче» show only women's and men's cards, so a card whose URL, name or description
 * contradicts its stored gender (or says «унісекс») becomes unisex (GenderClassifier#reclassify).
 * Cards the brand set by hand («Для кого», gender_set_manually) are never touched. The next
 * import refines the rest with the source's own category texts; a one-gender source's
 * default-gender (application-dev.yml) is applied by the import job on every start.
 */
public class V20261222_1200__recompute_product_gender extends BaseJavaMigration {

    @Override
    public void migrate(Context context) throws Exception {
        GenderBackfill.recompute(context.getConnection());
    }
}
