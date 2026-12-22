package ua.fulla.orders;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static ua.fulla.CheckoutTestSupport.asBuyer;
import static ua.fulla.CheckoutTestSupport.buyer;
import static ua.fulla.CheckoutTestSupport.importedProduct;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Dev demo ({@code fulla.checkout.demo-import-purchasable=true}, application-dev.yml): a
 * Published card of the demo import (no brand account) with a size in stock goes to the cart,
 * with variants from its sizes, and its order works with the fake payment.
 */
@SpringBootTest(properties = {
    "fulla.checkout.enabled=true",
    "fulla.checkout.demo-import-purchasable=true",
    "fulla.payments.provider=fake",
    "fulla.checkout.max-orders-per-minute=1000",
})
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class DemoImportCheckoutTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Test
    void anImportedCardWithSizesInStockCanBeBought() throws Exception {
        UUID product = importedProduct(jdbc, "One By One", "Сорочка", 1800,
            "[{\"label\":\"S\",\"available\":false},{\"label\":\"M\",\"available\":true}]");

        String variants = mvc.perform(get("/api/products/{id}/variants", product))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.purchasable").value(true))
            .andExpect(jsonPath("$.variants.length()").value(1))
            .andExpect(jsonPath("$.variants[0].size").value("M"))
            .andExpect(jsonPath("$.variants[0].available").value(true))
            .andExpect(jsonPath("$.variants[0].stock").doesNotExist())
            .andReturn().getResponse().getContentAsString();
        String sizeM = JsonPath.read(variants, "$.variants[0].id");
        // the sold-out size is an inactive variant: never offered
        String sizeS = jdbc.sql("SELECT id::text FROM product_variants WHERE product_id = :p AND size_label = 'S'")
            .param("p", product).query(String.class).single();
        assertThat(jdbc.sql("SELECT DISTINCT managed_by FROM product_variants WHERE product_id = :p")
            .param("p", product).query(String.class).list()).containsExactly("sizes");

        UUID buyer = buyer(jdbc);
        // a sold-out size can't be added
        addToCart(buyer, sizeS).andExpect(status().isConflict());
        addToCart(buyer, sizeM)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.groups[0].brandName").value("One By One"))
            .andExpect(jsonPath("$.itemCount").value(1));

        String placed = mvc.perform(post("/api/checkout/orders").with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"firstName":"Софія","lastName":"Шевченко","phone":"067 123 45 67","email":"sofia@example.com",
                     "deliveryMethod":"NP_WAREHOUSE","cityRef":"mock-kyiv","cityName":"Київ",
                     "warehouseRef":"mock-kyiv-w1","warehouseName":"Відділення №1",
                     "paymentMethod":"CARD","expectedTotalUah":1800,"acceptTerms":true}
                    """))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.paymentStatus").value("PENDING"))
            .andReturn().getResponse().getContentAsString();
        String url = JsonPath.read(placed, "$.payment.url");
        assertThat(url).startsWith("/checkout/pay/fake?payment=");
        String paymentId = url.substring(url.indexOf('=') + 1, url.indexOf('&'));
        String number = JsonPath.read(placed, "$.orderNumber");

        mvc.perform(post("/api/payments/fake/{p}/complete", paymentId).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"success\":true}"))
            .andExpect(status().isNoContent());
        mvc.perform(get("/api/me/orders/{n}", number).with(asBuyer(buyer)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.paymentStatus").value("PAID"))
            .andExpect(jsonPath("$.brandOrders.length()").value(1))
            .andExpect(jsonPath("$.brandOrders[0].items[0].size").value("M"));
        // the brand order belongs to the demo account of its brand, named as on the card
        assertThat(jdbc.sql("""
                SELECT bp.name FROM brand_orders bo JOIN brand_profiles bp ON bp.brand_id = bo.brand_id
                """).query(String.class).list()).containsExactly("One By One");
    }

    @Test
    void anOrderOfTwoImportedBrandsIsOneBrandOrderPerBrand() throws Exception {
        UUID shirt = importedProduct(jdbc, "One By One", "Сорочка", 1800,
            "[{\"label\":\"M\",\"available\":true}]");
        UUID sweater = importedProduct(jdbc, "Gunia Project", "Светр", 3200,
            "[{\"label\":\"L\",\"available\":true}]");
        UUID secondShirt = importedProduct(jdbc, "One By One", "Футболка", 900,
            "[{\"label\":\"S\",\"available\":true}]");
        UUID buyer = buyer(jdbc);
        for (UUID product : new UUID[] {shirt, sweater, secondShirt}) {
            String variants = mvc.perform(get("/api/products/{id}/variants", product))
                .andReturn().getResponse().getContentAsString();
            addToCart(buyer, JsonPath.read(variants, "$.variants[0].id")).andExpect(status().isOk());
        }

        String placed = mvc.perform(post("/api/checkout/orders").with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"firstName":"Софія","lastName":"Шевченко","phone":"067 123 45 67","email":"sofia@example.com",
                     "deliveryMethod":"NP_WAREHOUSE","cityRef":"mock-kyiv","cityName":"Київ",
                     "warehouseRef":"mock-kyiv-w1","warehouseName":"Відділення №1",
                     "paymentMethod":"CARD","expectedTotalUah":5900,"acceptTerms":true}
                    """))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String number = JsonPath.read(placed, "$.orderNumber");

        mvc.perform(get("/api/me/orders/{n}", number).with(asBuyer(buyer)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.brandOrders.length()").value(2));
        // each brand its own part (its own confirmation and delivery), with its own items
        assertThat(jdbc.sql("""
                SELECT bp.name || ':' || count(oi.id)
                FROM brand_orders bo
                JOIN brand_profiles bp ON bp.brand_id = bo.brand_id
                JOIN order_items oi ON oi.brand_order_id = bo.id
                JOIN orders o ON o.id = bo.order_id
                WHERE o.number = :number
                GROUP BY bp.name ORDER BY bp.name
                """).param("number", number).query(String.class).list())
            .containsExactly("Gunia Project:1", "One By One:2");
        // two different accounts, none of them the old shared one
        assertThat(jdbc.sql("""
                SELECT count(DISTINCT bo.brand_id) FROM brand_orders bo
                JOIN brand_accounts ba ON ba.id = bo.brand_id
                JOIN orders o ON o.id = bo.order_id
                WHERE o.number = :number AND ba.email <> 'demo-import-orders@fulla.example'
                """).param("number", number).query(Integer.class).single()).isEqualTo(2);
    }

    @Test
    void anImportedCardWithEverySizeSoldOutIsNotPurchasable() throws Exception {
        UUID product = importedProduct(jdbc, "Gunia Project", "Светр", 3200,
            "[{\"label\":\"M\",\"available\":false}]");
        mvc.perform(get("/api/products/{id}/variants", product))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.purchasable").value(false))
            .andExpect(jsonPath("$.variants.length()").value(0));
    }

    private org.springframework.test.web.servlet.ResultActions addToCart(UUID buyer, String variantId)
            throws Exception {
        return mvc.perform(post("/api/cart/items").with(asBuyer(buyer)).with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"variantId\":\"" + variantId + "\",\"quantity\":1}"));
    }
}
