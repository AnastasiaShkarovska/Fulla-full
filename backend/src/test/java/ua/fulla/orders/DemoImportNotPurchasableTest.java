package ua.fulla.orders;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static ua.fulla.CheckoutTestSupport.importedProduct;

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
 * Without {@code fulla.checkout.demo-import-purchasable} (the default, prod): a card of the demo
 * import can't go to the cart, even with sizes in stock.
 */
@SpringBootTest(properties = "fulla.checkout.enabled=true")
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class DemoImportNotPurchasableTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Test
    void anImportedCardCantGoToTheCart() throws Exception {
        UUID product = importedProduct(jdbc, "One By One", "Сорочка", 1800,
            "[{\"label\":\"M\",\"available\":true}]");
        mvc.perform(get("/api/products/{id}/variants", product))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.purchasable").value(false))
            .andExpect(jsonPath("$.variants.length()").value(0));

        // a variant made earlier (e.g. while the flag was on) is refused too
        UUID variant = jdbc.sql("""
                INSERT INTO product_variants (product_id, size_label, managed_by) VALUES (:p, 'M', 'sizes')
                RETURNING id
                """).param("p", product).query(UUID.class).single();
        mvc.perform(post("/api/cart/items").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"variantId\":\"" + variant + "\",\"quantity\":1}"))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("PRODUCT_UNAVAILABLE"));
    }
}
