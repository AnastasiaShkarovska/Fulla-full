package ua.fulla.common;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;

import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;

@SpringBootTest
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class SchemaMigrationTest {

    @Autowired
    JdbcClient jdbc;

    @Test
    void flywayCreatesTheDocumentedTables() {
        List<String> tables = jdbc.sql("""
                SELECT table_name FROM information_schema.tables
                WHERE table_schema = 'public' AND table_name <> 'flyway_schema_history'
                """)
            .query(String.class)
            .list();

        assertThat(tables).containsExactlyInAnyOrder(
            "brand_accounts", "brand_profiles", "products", "images", "buyer_accounts", "favorites",
            // demo catalogue import, ADR-0014 (data-model.md §5)
            "catalog_sources", "source_brands",
            // brand site import state, ADR-0017
            "brand_imports",
            // store cities of a brand (data-model.md §2.7)
            "brand_store_cities",
            // popularity of brands (data-model.md §2.8)
            "brand_clicks",
            // buyer password reset codes, DEMO (data-model.md §2.9)
            "buyer_password_reset_codes",
            // checkout on the platform, behind fulla.checkout.enabled (ADR-0029)
            "product_variants", "carts", "cart_items", "orders", "brand_orders", "order_items",
            "payments", "payment_events",
            // «Дані для доставки» of a logged-in buyer, prefilled on /checkout (not yet in data-model.md)
            "buyer_delivery_profile",
            // FULLA+: the demo subscription and the private try-on photo (ADR-0030)
            "buyer_subscriptions", "buyer_try_on_photos", "buyer_style_preferences");
    }
}
