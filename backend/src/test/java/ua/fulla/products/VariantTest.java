package ua.fulla.products;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static ua.fulla.CheckoutTestSupport.asBrand;
import static ua.fulla.CheckoutTestSupport.brand;
import static ua.fulla.CheckoutTestSupport.publishedProduct;

import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

/** Sizes with stock (ADR-0029): derived from the import, edited by the brand. */
@SpringBootTest(properties = "fulla.checkout.enabled=true")
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class VariantTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Test
    void importedSizesBecomeVariantsWithUnknownStock() throws Exception {
        UUID brand = brand(jdbc, "Lileya");
        UUID product = publishedProduct(jdbc, brand, "Сукня", 2400,
            "[{\"label\":\"S\",\"available\":true},{\"label\":\"M\",\"available\":false},{\"label\":\"L\",\"available\":true,\"quantity\":2}]");

        mvc.perform(get("/api/products/{id}/variants", product))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.purchasable").value(true))
            // the sold-out M is not offered; stock is unknown («під замовлення»), so not in the JSON
            .andExpect(jsonPath("$.variants.length()").value(2))
            .andExpect(jsonPath("$.variants[0].size").value("S"))
            .andExpect(jsonPath("$.variants[0].available").value(true))
            .andExpect(jsonPath("$.variants[0].stock").doesNotExist())
            .andExpect(jsonPath("$.variants[1].size").value("L"));

        // reading twice does not add rows
        mvc.perform(get("/api/products/{id}/variants", product)).andExpect(status().isOk());
        assertThat(jdbc.sql("SELECT count(*) FROM product_variants WHERE product_id = :p").param("p", product)
            .query(Integer.class).single()).isEqualTo(3);
    }

    @Test
    void aCardWithoutSizesHasOneSize() throws Exception {
        UUID product = publishedProduct(jdbc, brand(jdbc, "Lileya"), "Шарф", 900, null);
        mvc.perform(get("/api/products/{id}/variants", product))
            .andExpect(jsonPath("$.variants.length()").value(1))
            .andExpect(jsonPath("$.variants[0].size").value(VariantService.ONE_SIZE));
    }

    @Test
    void brandSetsStockPerSizeAndKeepsVariantIds() throws Exception {
        UUID brand = brand(jdbc, "Lileya");
        UUID product = publishedProduct(jdbc, brand, "Сукня", 2400,
            "[{\"label\":\"S\",\"available\":true},{\"label\":\"M\",\"available\":true}]");
        String sId = com.jayway.jsonpath.JsonPath.read(
            mvc.perform(get("/api/brand/products/{id}/variants", product).with(asBrand(brand)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(),
            "$.variants[0].id");

        mvc.perform(put("/api/brand/products/{id}/variants", product).with(asBrand(brand)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"variants":[{"size":"S","sku":"DR-S","stock":3},{"size":"XL","stock":0},{"size":"L","stock":null}]}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.variants.length()").value(3))
            .andExpect(jsonPath("$.variants[0].id").value(sId))
            .andExpect(jsonPath("$.variants[0].stock").value(3))
            .andExpect(jsonPath("$.variants[0].sku").value("DR-S"))
            .andExpect(jsonPath("$.variants[1].available").value(false))
            .andExpect(jsonPath("$.variants[2].stock").doesNotExist());

        // M is gone for buyers; the import no longer changes the brand's list
        mvc.perform(get("/api/products/{id}/variants", product))
            .andExpect(jsonPath("$.variants.length()").value(3))
            .andExpect(jsonPath("$.variants[?(@.size == 'M')]").isEmpty());
    }

    @Test
    void duplicateSizesAndNegativeStockAreRefused() throws Exception {
        UUID brand = brand(jdbc, "Lileya");
        UUID product = publishedProduct(jdbc, brand, "Сукня", 2400, null);
        for (String body : new String[] {
                "{\"variants\":[{\"size\":\"S\"},{\"size\":\" s \"}]}",
                "{\"variants\":[{\"size\":\"S\",\"stock\":-1}]}",
                "{\"variants\":[]}",
                "{\"variants\":[{\"size\":\"S\",\"sku\":\"bad sku\"}]}"}) {
            mvc.perform(put("/api/brand/products/{id}/variants", product).with(asBrand(brand)).with(csrf())
                    .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VARIANTS_INVALID"));
        }
    }

    @Test
    void anotherBrandsCardLooksUnknown() throws Exception {
        UUID owner = brand(jdbc, "Lileya");
        UUID product = publishedProduct(jdbc, owner, "Сукня", 2400, null);
        mvc.perform(get("/api/brand/products/{id}/variants", product).with(asBrand(brand(jdbc, "Other"))))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
    }

    @Test
    void aBrandWithoutConsentIsNotPurchasable() throws Exception {
        UUID brand = brand(jdbc, "Lileya");
        jdbc.sql("UPDATE brand_profiles SET consent_given_at = NULL, consent_text = NULL WHERE brand_id = :b")
            .param("b", brand).update();
        UUID product = publishedProduct(jdbc, brand, "Сукня", 2400, null);
        mvc.perform(get("/api/products/{id}/variants", product))
            .andExpect(jsonPath("$.purchasable").value(false))
            .andExpect(jsonPath("$.variants.length()").value(0));
    }
}
