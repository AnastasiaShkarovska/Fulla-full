package ua.fulla.catalogimport;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import ua.fulla.products.ProductSize;

/** {@code GET /api/products/{id}/complete-the-look} («Доповни образ», api.md §2.2) on embedded Postgres. */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class CompleteTheLookApiTest {

    @Autowired
    CatalogSyncService sync;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    MockMvc mvc;

    @Test
    void aSkirtGetsTopsOfItsBrandFirstAsFeedCards() throws Exception {
        String code = "l-" + UUID.randomUUID().toString().substring(0, 8);
        UUID sourceId = sync.registerSource(code, "https://" + code + ".example.com");
        String brand = "Look " + code;
        sync.apply(sourceId, CatalogSyncTest.complete(
            item("SK", brand, "Спідниця жіноча міді чорна", "чорний", true),
            item("SH", brand, "Сорочка жіноча біла", "білий", true),
            item("SK2", brand, "Спідниця жіноча плісе сіра", "сірий", true),
            item("TS", brand, "Футболка жіноча біла", "білий", false)));
        UUID skirt = id(sourceId, "SK");
        UUID shirt = id(sourceId, "SH");

        String json = mvc.perform(get("/api/products/" + skirt + "/complete-the-look"))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        List<Map<String, Object>> items = JsonPath.read(json, "$.items");
        assertThat(items).isNotEmpty().hasSizeLessThanOrEqualTo(6);
        // The same brand first; the FeedCard fields of the feed (api.md §2.2).
        assertThat(items.getFirst()).containsEntry("id", shirt.toString())
            .containsKeys("name", "brandName", "priceUah", "photoUrl", "productUrl", "category");
        assertThat(items).extracting(i -> i.get("category"))
            .allMatch(c -> List.of("tops", "shirts", "knitwear", "jackets", "outerwear").contains(c));
        assertThat(items).extracting(i -> i.get("id")).doesNotContain(skirt.toString(), id(sourceId, "SK2").toString(),
            id(sourceId, "TS").toString());
    }

    @Test
    void unknownCardIs404AndABadIdIs400() throws Exception {
        mvc.perform(get("/api/products/" + UUID.randomUUID() + "/complete-the-look"))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
        mvc.perform(get("/api/products/not-a-uuid/complete-the-look"))
            .andExpect(status().isBadRequest());
    }

    private UUID id(UUID sourceId, String externalId) {
        return jdbc.sql("SELECT id FROM products WHERE source_id = :s AND external_id = :e")
            .param("s", sourceId).param("e", externalId).query(UUID.class).single();
    }

    private static ImportedItem item(String id, String brand, String name, String color, boolean inStock) {
        return new ImportedItem(id, brand, name, 1500, "https://shop.example.com/" + id + ".jpg",
            "https://shop.example.com/" + id, true, List.of(new ProductSize("S", inStock)),
            ImportText.colors(color), null, null);
    }
}
