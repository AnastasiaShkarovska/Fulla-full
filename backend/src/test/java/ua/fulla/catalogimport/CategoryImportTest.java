package ua.fulla.catalogimport;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.net.URI;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import ua.fulla.products.ProductSize;

/**
 * Categories in both imports (ADR-0019): the source's own category data wins over the name, a
 * re-import follows the site, and a category the brand chose by hand is never overwritten.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class CategoryImportTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    BrandImportService imports;

    @Autowired
    CatalogSyncService sync;

    @Test
    void shopifyProductTypeAndFeedCategoryReachTheItem() {
        String shopify = """
            {"products":[{"handle":"nina","title":"Модель Ніна","product_type":"Спідниці",
              "variants":[{"price":"1500.00","available":true}],"images":[{"src":"https://cdn.example.com/n.jpg"}]}]}
            """;
        var parsed = ShopifyProducts.parse(shopify, URI.create("https://shop.example.com"), "Brand", 10);
        assertThat(parsed.items()).singleElement().satisfies(item -> {
            assertThat(item.sourceCategories()).containsExactly("Спідниці");
            assertThat(item.category().key()).isEqualTo("skirts");
        });
    }

    @Test
    void brandImportGuessesTheCategoryAndFollowsTheSite() throws Exception {
        Brand brand = brand();
        imports.apply(brand.id(), complete(brand, item(brand, "/p/a", "Модель А", List.of("Сукні"))));
        assertThat(categoryOf(brand, "/p/a")).isEqualTo("dresses");

        // The shop moved it to another type: the next import follows (nothing chosen by hand).
        var counts = imports.apply(brand.id(), complete(brand, item(brand, "/p/a", "Модель А", List.of("Комбінезони"))));
        assertThat(counts.updated()).isEqualTo(1);
        assertThat(categoryOf(brand, "/p/a")).isEqualTo("jumpsuits");
    }

    @Test
    void aCategoryChosenByHandIsNeverOverwrittenByAnImport() throws Exception {
        Brand brand = brand();
        imports.apply(brand.id(), complete(brand, item(brand, "/p/b", "Сукня Ліна", List.of())));
        String id = jdbc.sql("SELECT id FROM products WHERE brand_id = :b AND external_id = '/p/b'")
            .param("b", brand.id()).query(String.class).single();

        mvc.perform(put("/api/brand/products/" + id).with(csrf()).session(brand.session())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Сукня Ліна\",\"category\":\"suits\",\"priceUah\":1500,\"photoImageId\":null,"
                    + "\"photoUrl\":\"https://cdn.example.com/p/b.jpg\",\"productUrl\":\"https://" + brand.domain()
                    + "/p/b\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.category").value("suits"));

        imports.apply(brand.id(), complete(brand, item(brand, "/p/b", "Сукня Ліна", List.of("Сукні"))));
        assertThat(categoryOf(brand, "/p/b")).isEqualTo("suits");
    }

    @Test
    void demoImportStoresTheCategory() {
        String code = "cat" + UUID.randomUUID().toString().substring(0, 8);
        UUID sourceId = sync.registerSource(code, "https://" + code + ".example.com");
        ImportedItem coat = new ImportedItem("C1", "Demo", "Модель 12", 3000, "https://cdn.example.com/c1.jpg",
            "https://shop.example.com/c1", true, List.of(), List.of(), null, null,
            List.of("Apparel & Accessories > Clothing > Outerwear > Coats & Jackets"));
        sync.apply(sourceId, new ImportBatch(List.of(coat), true));

        String category = jdbc.sql("SELECT category FROM products WHERE source_id = :s AND external_id = 'C1'")
            .param("s", sourceId).query(String.class).single();
        assertThat(category).isEqualTo("outerwear");
    }

    // ---------- helpers ----------

    record Brand(MockHttpSession session, UUID id, String domain) {}

    private static ImportedItem item(Brand brand, String path, String name, List<String> sourceCategories) {
        return new ImportedItem(path, "x", name, 1500, "https://cdn.example.com" + path + ".jpg",
            "https://" + brand.domain() + path, true, List.of(new ProductSize("M", true)), List.of(), null, null,
            sourceCategories);
    }

    private static ImportBatch complete(Brand brand, ImportedItem... items) {
        Set<String> listed = new LinkedHashSet<>();
        for (ImportedItem item : items) {
            listed.add(item.externalId());
        }
        return new ImportBatch(List.of(items), true, listed, "sitemap", null, 0);
    }

    private String categoryOf(Brand brand, String externalId) {
        return jdbc.sql("SELECT category FROM products WHERE brand_id = :b AND external_id = :e")
            .param("b", brand.id()).param("e", externalId).query(String.class).single();
    }

    private Brand brand() throws Exception {
        String domain = "c" + UUID.randomUUID().toString().substring(0, 12) + ".ua";
        var result = mvc.perform(post("/api/brand/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"owner-" + UUID.randomUUID() + "@gmail.com\",\"password\":\"secret-123\","
                    + "\"contactName\":\"Olena\",\"name\":\"Lileya\",\"websiteUrl\":\"https://" + domain + "\"}"))
            .andExpect(status().isCreated())
            .andReturn();
        String brandId = JsonPath.read(result.getResponse().getContentAsString(), "$.brandId");
        return new Brand((MockHttpSession) result.getRequest().getSession(false), UUID.fromString(brandId), domain);
    }
}
