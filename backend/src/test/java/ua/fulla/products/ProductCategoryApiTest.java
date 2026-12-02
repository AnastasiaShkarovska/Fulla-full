package ua.fulla.products;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.sql.Connection;
import java.util.Map;
import java.util.UUID;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Clothing categories (ADR-0019) on embedded Postgres: the brand card endpoints, the feed, the
 * schema checks and the one-time backfill of existing cards.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class ProductCategoryApiTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    DataSource dataSource;

    @Test
    void createWithoutCategoryGuessesItFromTheName() throws Exception {
        MockHttpSession brand = brand();
        create(brand, "Сукня міді", null)
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.category").value("dresses"));
        create(brand, "Шарф кашеміровий", null)
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.category").value("other"));
    }

    @Test
    void createWithCategoryKeepsTheBrandsChoice() throws Exception {
        MockHttpSession brand = brand();
        String id = id(create(brand, "Сукня-сорочка", "shirts").andExpect(status().isCreated())
            .andExpect(jsonPath("$.category").value("shirts")));
        assertThat(row(id)).containsEntry("category", "shirts").containsEntry("category_set_manually", true);

        mvc.perform(get("/api/brand/products").session(brand))
            .andExpect(jsonPath("$[0].category").value("shirts"));
    }

    @Test
    void editChangesTheCategoryAndMarksItManual() throws Exception {
        MockHttpSession brand = brand();
        String id = id(create(brand, "Футболка", null));
        assertThat(row(id)).containsEntry("category", "tops").containsEntry("category_set_manually", false);

        // No category in the body: the stored one stays.
        update(brand, id, "Футболка базова", null).andExpect(status().isOk())
            .andExpect(jsonPath("$.category").value("tops"));
        assertThat(row(id)).containsEntry("category_set_manually", false);

        update(brand, id, "Футболка базова", "home").andExpect(status().isOk())
            .andExpect(jsonPath("$.category").value("home"));
        assertThat(row(id)).containsEntry("category", "home").containsEntry("category_set_manually", true);
    }

    @Test
    void unknownCategoryIsValidationFailed() throws Exception {
        MockHttpSession brand = brand();
        create(brand, "Сукня", "hats")
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
            .andExpect(jsonPath("$.error.fields.category").value("VALIDATION_FAILED"));
        create(brand, "Сукня", "Dresses").andExpect(status().isBadRequest());
    }

    @Test
    void feedReturnsTheCategoryKey() throws Exception {
        MockHttpSession brand = brand();
        String id = id(create(brand, "Модель Ліна", "jumpsuits"));
        mvc.perform(post("/api/brand/products/" + id + "/publish").with(csrf()).session(brand))
            .andExpect(status().isOk());

        mvc.perform(get("/api/feed?limit=1000"))
            .andExpect(jsonPath("$.items[?(@.id == '" + id + "')].category").value("jumpsuits"));
    }

    @Test
    void theDatabaseRefusesAnUnknownCategory() throws Exception {
        String id = id(create(brand(), "Сукня", null));
        assertThatThrownBy(() -> jdbc.sql("UPDATE products SET category = 'hats' WHERE id = :id")
                .param("id", UUID.fromString(id)).update())
            .isInstanceOf(DataIntegrityViolationException.class)
            .hasMessageContaining("products_category_known");
    }

    @Test
    void backfillFillsExistingCardsButKeepsManualOnes() throws Exception {
        MockHttpSession brand = brand();
        String coat = id(create(brand, "Пальто вовняне", null));
        String scarf = id(create(brand, "Шарф", null));
        String manual = id(create(brand, "Сукня", "skirts"));
        // As before the migration: every card 'other'; the manual one keeps its value.
        jdbc.sql("UPDATE products SET category = 'other' WHERE id IN (:a, :b)")
            .param("a", UUID.fromString(coat)).param("b", UUID.fromString(scarf)).update();

        Map<ProductCategory, Integer> counts;
        try (Connection connection = dataSource.getConnection()) {
            counts = CategoryBackfill.run(connection);
        }

        assertThat(row(coat)).containsEntry("category", "outerwear");
        assertThat(row(scarf)).containsEntry("category", "other");
        assertThat(row(manual)).containsEntry("category", "skirts");
        int total = jdbc.sql("SELECT count(*) FROM products").query(Integer.class).single();
        assertThat(counts.values().stream().mapToInt(Integer::intValue).sum()).isEqualTo(total);
    }

    @Test
    void theMigrationRanOnStartup() {
        boolean applied = jdbc.sql("""
                SELECT success FROM flyway_schema_history WHERE script LIKE '%backfill_product_categories%'
                """).query(Boolean.class).single();
        assertThat(applied).isTrue();
    }

    // ---------- helpers ----------

    private ResultActions create(MockHttpSession brand, String name, String category) throws Exception {
        return mvc.perform(post("/api/brand/products").with(csrf()).session(brand)
            .contentType(MediaType.APPLICATION_JSON).content(body(name, category)));
    }

    private ResultActions update(MockHttpSession brand, String id, String name, String category) throws Exception {
        return mvc.perform(put("/api/brand/products/" + id).with(csrf()).session(brand)
            .contentType(MediaType.APPLICATION_JSON).content(body(name, category)));
    }

    private static String body(String name, String category) {
        return "{\"name\":\"" + name + "\",\"priceUah\":2400,\"photoImageId\":null,"
            + "\"photoUrl\":\"https://cdn.example.com/x.jpg\",\"productUrl\":\"https://brand.example.com/x\""
            + (category == null ? "" : ",\"category\":\"" + category + "\"") + "}";
    }

    private static String id(ResultActions result) throws Exception {
        return JsonPath.read(result.andReturn().getResponse().getContentAsString(), "$.id");
    }

    private Map<String, Object> row(String id) {
        return jdbc.sql("SELECT category, category_set_manually FROM products WHERE id = :id")
            .param("id", UUID.fromString(id)).query().singleRow();
    }

    /** A registered brand with a name and consent. */
    private MockHttpSession brand() throws Exception {
        MockHttpSession session = (MockHttpSession) mvc.perform(post("/api/brand/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"brand-" + UUID.randomUUID() + "@example.com\",\"password\":\"secret-123\","
                    + "\"contactName\":\"Olena\",\"name\":\"Test Brand\",\"websiteUrl\":\"https://brand.example.com\"}"))
            .andExpect(status().isCreated())
            .andReturn().getRequest().getSession(false);
        mvc.perform(put("/api/brand/profile").with(csrf()).session(session)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Test Brand\",\"logoImageId\":null,\"logoUrl\":null,\"consentGiven\":true}"))
            .andExpect(status().isOk());
        return session;
    }
}
