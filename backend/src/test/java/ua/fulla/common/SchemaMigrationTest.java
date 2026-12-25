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
            "buyer_subscriptions", "buyer_try_on_photos", "buyer_style_preferences",
            // the swipe feed's ranking (ADR-0031): anonymous likes per hour, a buyer's swipes of 14 days
            "product_likes", "buyer_swipes",
            // «Знижки й акції»: promo codes, «Щасливий свайп», the bonus account
            "promo_codes", "lucky_offers", "bonus_ledger",
            // product reviews: the buyer's rating and text, the brand's reply (not yet in data-model.md)
            "product_reviews",
            // payments to each brand's own LiqPay (ADR-0033); brand_sales_stats is a view
            "brand_payment_settings", "brand_sales_stats",
            // returns and exchanges, the FULLA administrator (ADR-0034)
            "admin_accounts", "brand_return_settings", "return_requests", "return_items", "return_photos",
            "return_status_history", "return_refunds",
            // «Запитати бренд»: question threads, their messages and reports (ADR-0035)
            "product_questions", "question_messages", "question_reports",
            // brand rewards: daily snapshots, «Бренд тижня», the administrator's removals (ADR-0037)
            "brand_rewards", "brand_of_week", "brand_reward_revocations",
            // «Пошиття під мірки»: the buyer's saved measurements (api.md §2.8)
            "buyer_measurements",
            // «Реклама на FULLA»: the requests of /advertise (api.md §2.10)
            "advertise_requests");
    }
}
