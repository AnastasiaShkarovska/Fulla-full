package ua.fulla.feed;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import ua.fulla.products.ImportedCard;
import ua.fulla.products.ProductCategory;
import ua.fulla.products.ProductColor;
import ua.fulla.products.ProductGender;
import ua.fulla.products.ProductService;
import ua.fulla.products.ProductSize;

/**
 * «Каталог» in the buyer header: GET /api/catalog/counts (the counters per section and category,
 * cached 5 minutes) and ?gender= of GET /api/search (its section links). The database is shared
 * with other tests, so the counts are compared before and after this test's own cards.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class CatalogCountsTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    ProductService products;

    @Autowired
    FeedRepository repository;

    UUID source;
    UUID brand;

    @BeforeEach
    void source() {
        String code = "cc-" + UUID.randomUUID().toString().substring(0, 8);
        source = jdbc.sql("INSERT INTO catalog_sources (code, base_url) VALUES (:c, :u) RETURNING id")
            .param("c", code).param("u", "https://" + code + ".example.com").query(UUID.class).single();
        brand = jdbc.sql("INSERT INTO source_brands (source_id, name) VALUES (:s, :n) RETURNING id")
            .param("s", source).param("n", "Kataloh " + code).query(UUID.class).single();
    }

    private UUID card(String name, String category, ProductGender gender, boolean published) {
        UUID id = products.upsertImported(new ImportedCard(source, brand, UUID.randomUUID().toString(), name, 1500,
            "https://cdn.example.com/" + UUID.randomUUID() + ".jpg", "https://shop.example.com/" + UUID.randomUUID(),
            true, List.of(new ProductSize("M", true)), List.of(new ProductColor("чорний", null)), null, null,
            ProductCategory.fromKey(category).orElseThrow(), gender));
        if (!published) {
            jdbc.sql("UPDATE products SET status = 'draft', published_at = NULL WHERE id = :id").param("id", id).update();
        }
        return id;
    }

    /** A clock the test moves by hand. */
    private static final class MovingClock extends Clock {
        Instant now = Instant.parse("2026-12-11T10:00:00Z");

        @Override
        public java.time.ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(java.time.ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }

    private static int count(Map<String, Integer> counts, String category) {
        return counts.getOrDefault(category, 0);
    }

    @Test
    void countsEachSectionsPublishedCardsAndKeepsThemFiveMinutes() {
        MovingClock clock = new MovingClock();
        CatalogCountsService service = new CatalogCountsService(repository, clock);
        CatalogCountsService.CatalogCounts before = service.counts();

        card("Сукня міді", "dresses", ProductGender.WOMEN, true);
        card("Сукня максі", "dresses", ProductGender.WOMEN, true);
        card("Сукня чернетка", "dresses", ProductGender.WOMEN, false);
        card("Сорочка лляна", "shirts", ProductGender.MEN, true);
        card("Футболка базова", "tops", ProductGender.UNISEX, true);

        clock.now = clock.now.plus(Duration.ofMinutes(4));
        assertThat(service.counts()).as("cached for five minutes").isSameAs(before);

        clock.now = clock.now.plus(Duration.ofMinutes(1));
        CatalogCountsService.CatalogCounts after = service.counts();
        assertThat(count(after.women(), "dresses")).as("Published women's only")
            .isEqualTo(count(before.women(), "dresses") + 2);
        assertThat(count(after.men(), "shirts")).isEqualTo(count(before.men(), "shirts") + 1);
        assertThat(count(after.men(), "dresses")).isEqualTo(count(before.men(), "dresses"));
        assertThat(count(after.women(), "tops")).as("unisex is in neither section")
            .isEqualTo(count(before.women(), "tops"));
        assertThat(count(after.men(), "tops")).isEqualTo(count(before.men(), "tops"));
        assertThat(after.women().values()).allMatch(n -> n > 0);
        assertThat(List.copyOf(after.women().keySet())).as("the fixed order of the categories")
            .isEqualTo(ProductCategory.keys().stream().filter(after.women()::containsKey).toList());
    }

    @Test
    void endpointIsPublicWithTheContractShapeAndACacheHeader() throws Exception {
        card("Пальто вовняне", "outerwear", ProductGender.WOMEN, true);
        String json = mvc.perform(get("/api/catalog/counts"))
            .andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "max-age=300, public"))
            .andExpect(jsonPath("$.women").isMap())
            .andExpect(jsonPath("$.men").isMap())
            .andReturn().getResponse().getContentAsString();
        Map<String, Object> body = JsonPath.read(json, "$");
        assertThat(body).containsOnlyKeys("women", "men");
        Map<String, Integer> women = JsonPath.read(json, "$.women");
        assertThat(ProductCategory.keys()).containsAll(women.keySet());
    }

    @Test
    void searchKeepsToTheSectionOfGender() throws Exception {
        UUID women = card("Пуховик довгий", "outerwear", ProductGender.WOMEN, true);
        UUID men = card("Пуховик короткий", "outerwear", ProductGender.MEN, true);
        UUID unisex = card("Пуховик оверсайз", "outerwear", ProductGender.UNISEX, true);

        List<String> all = JsonPath.read(mvc.perform(get("/api/search").param("q", "пухов")
                .param("category", "outerwear").param("pageSize", "60"))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.items[*].id");
        assertThat(all).as("a stem finds the whole word").contains(women.toString(), men.toString(), unisex.toString());

        String json = mvc.perform(get("/api/search").param("q", "пухов").param("category", "outerwear")
                .param("gender", "women").param("pageSize", "60"))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        List<String> womens = JsonPath.read(json, "$.items[*].id");
        assertThat(womens).contains(women.toString()).doesNotContain(men.toString(), unisex.toString());
        List<String> genders = JsonPath.read(json, "$.items[*].gender");
        assertThat(genders).containsOnly("WOMEN");

        mvc.perform(get("/api/search").param("q", "пухов").param("gender", "kids"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"));
    }
}
