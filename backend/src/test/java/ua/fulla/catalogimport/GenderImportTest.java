package ua.fulla.catalogimport;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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
import org.springframework.test.web.servlet.MockMvc;
import ua.fulla.products.ProductGender;
import ua.fulla.products.ProductSize;

/**
 * Gender in the imports: from the source's category data, the product URL and the name, stored
 * on the card and followed by the next import.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class GenderImportTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    BrandImportService imports;

    @Test
    void shopifyProductTypeAndHandleGiveTheGender() {
        String shopify = """
            {"products":[
              {"handle":"nina","title":"Модель Ніна","product_type":"Жіночі сорочки",
               "variants":[{"price":"1500.00","available":true}],"images":[{"src":"https://cdn.example.com/n.jpg"}]},
              {"handle":"ostap","title":"Сорочка Остап","product_type":"Men",
               "variants":[{"price":"1500.00","available":true}],"images":[{"src":"https://cdn.example.com/o.jpg"}]},
              {"handle":"tysha","title":"Худі Тиша","product_type":"Худі",
               "variants":[{"price":"1500.00","available":true}],"images":[{"src":"https://cdn.example.com/t.jpg"}]}]}
            """;
        var parsed = ShopifyProducts.parse(shopify, URI.create("https://shop.example.com"), "Brand", 10);
        assertThat(parsed.items()).extracting(ImportedItem::gender)
            .containsExactly(ProductGender.WOMEN, ProductGender.MEN, ProductGender.UNISEX);
    }

    @Test
    void theBrandImportStoresTheGenderOfEveryItem() throws Exception {
        var brand = brand();
        imports.apply(brand.id(), complete(
            item(brand, "/dlya-zhinok/futbolka-1", "Футболка базова", List.of()),
            item(brand, "/dlya-cholovikiv/futbolka-2", "Футболка базова", List.of()),
            item(brand, "/p/sukni-3", "Сукня Ліна", List.of()),
            item(brand, "/p/4", "Худі Тиша", List.of()),
            item(brand, "/p/5", "Футболка", List.of("Чоловічий одяг > Футболки"))));
        assertThat(genderOf(brand, "/dlya-zhinok/futbolka-1")).isEqualTo("women");
        assertThat(genderOf(brand, "/dlya-cholovikiv/futbolka-2")).isEqualTo("men");
        assertThat(genderOf(brand, "/p/sukni-3")).isEqualTo("women");
        assertThat(genderOf(brand, "/p/4")).isEqualTo("unisex");
        assertThat(genderOf(brand, "/p/5")).isEqualTo("men");

        // The shop moved the item to the women's section: the next import follows.
        imports.apply(brand.id(), complete(item(brand, "/p/5", "Футболка", List.of("Жіночий одяг > Футболки"))));
        assertThat(genderOf(brand, "/p/5")).isEqualTo("women");
    }

    // ---------- helpers ----------

    record Brand(UUID id, String domain) {}

    private static ImportedItem item(Brand brand, String path, String name, List<String> sourceCategories) {
        return new ImportedItem(path, "x", name, 1500, "https://cdn.example.com" + path + ".jpg",
            "https://" + brand.domain() + path, true, List.of(new ProductSize("M", true)), List.of(), null, null,
            sourceCategories);
    }

    private static ImportBatch complete(ImportedItem... items) {
        Set<String> listed = new LinkedHashSet<>();
        for (ImportedItem item : items) {
            listed.add(item.externalId());
        }
        return new ImportBatch(List.of(items), true, listed, "sitemap", null, 0);
    }

    private String genderOf(Brand brand, String externalId) {
        return jdbc.sql("SELECT gender FROM products WHERE brand_id = :b AND external_id = :e")
            .param("b", brand.id()).param("e", externalId).query(String.class).single();
    }

    private Brand brand() throws Exception {
        String domain = "g" + UUID.randomUUID().toString().substring(0, 12) + ".ua";
        var result = mvc.perform(post("/api/brand/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"owner-" + UUID.randomUUID() + "@gmail.com\",\"password\":\"secret-123\","
                    + "\"contactName\":\"Olena\",\"name\":\"Lileya\",\"websiteUrl\":\"https://" + domain + "\"}"))
            .andExpect(status().isCreated())
            .andReturn();
        String brandId = JsonPath.read(result.getResponse().getContentAsString(), "$.brandId");
        return new Brand(UUID.fromString(brandId), domain);
    }
}
