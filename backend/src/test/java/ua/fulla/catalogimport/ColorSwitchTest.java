package ua.fulla.catalogimport;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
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
import ua.fulla.products.ProductColor;
import ua.fulla.products.ProductService;
import ua.fulla.products.ProductSize;
import ua.fulla.products.PublishedImport;

/**
 * Colour switching on the open card (2026-12-10): the importers collect each colour's own photo,
 * link and sizes; a product is stored as one card per colour, linked by {@code model_key}; the
 * feed gives every colour of a model its colours ({@code modelKey}, {@code modelColors}).
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
@SuppressWarnings("unchecked")
class ColorSwitchTest {

    @Autowired
    CatalogSyncService sync;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    MockMvc mvc;

    @Autowired
    ProductService products;

    UUID sourceId;
    String brand;

    @BeforeEach
    void newSource() {
        String code = "c-" + UUID.randomUUID().toString().substring(0, 8);
        sourceId = sync.registerSource(code, "https://" + code + ".example.com");
        brand = "Бренд " + code;
    }

    // ---------- reading the colours ----------

    @Test
    void merchantFeedGivesEachColourWithItsOwnPhotoItsOwnCardData() {
        MerchantFeed.Parsed parsed = merchant(
            item("G1", "S", "жовтий", "zhovta", "in_stock"),
            item("G1", "M", "жовтий", "zhovta", "out_of_stock"),
            item("G1", "S", "блакитний", "blakytna", "in_stock"),
            // Two colours with one photo: neither can be shown on its own.
            item("G1", "S", "чорний", "shared", "in_stock"),
            item("G1", "S", "білий", "shared", "in_stock"));

        assertThat(parsed.items()).as("still one product: the caps count it once").hasSize(1);
        ImportedItem product = parsed.items().getFirst();
        assertThat(product.colors()).extracting(ProductColor::name)
            .containsExactly("жовтий", "блакитний", "чорний", "білий");
        assertThat(product.colorVariants()).extracting(v -> v.color().name()).containsExactly("жовтий", "блакитний");
        ImportedItem.ColorVariant yellow = product.colorVariants().getFirst();
        assertThat(yellow.name()).isEqualTo("Жіноча бавовняна футболка жовтий");
        assertThat(yellow.photoUrl()).isEqualTo("https://shop.example.com/zhovta.jpg");
        assertThat(yellow.productUrl()).isEqualTo("https://shop.example.com/store/zhovta");
        assertThat(yellow.priceUah()).isEqualTo(800);
        assertThat(yellow.sizes()).containsExactly(new ProductSize("S", true), new ProductSize("M", false));
        assertThat(yellow.available()).isTrue();
    }

    @Test
    void oneColourOrOnePhotoForAllIsNoColourSwitch() {
        assertThat(merchant(item("G2", "S", "жовтий", "a", "in_stock"), item("G2", "M", "жовтий", "a", "in_stock"))
            .items().getFirst().colorVariants()).isEmpty();
        assertThat(merchant(item("G3", "S", "жовтий", "same", "in_stock"), item("G3", "S", "синій", "same", "in_stock"))
            .items().getFirst().colorVariants()).isEmpty();
    }

    @Test
    void splitKeepsTheProductIdForTheFirstColourAndGivesTheOthersTheirOwn() {
        ImportedItem product = merchant(item("G4", "S", "жовтий", "y", "in_stock"),
            item("G4", "S", "синій", "b", "in_stock")).items().getFirst();

        List<ColorSplit.Part> parts = ColorSplit.parts(product);

        assertThat(parts).extracting(p -> p.item().externalId())
            .containsExactly("G4", ColorSplit.colorId("G4", "синій"));
        assertThat(parts.get(1).item().externalId()).matches("G4~c[0-9a-f]{8}");
        assertThat(parts).extracting(ColorSplit.Part::modelKey).containsOnly("g:G4");
        assertThat(parts.get(1).item().photoUrl()).isEqualTo("https://shop.example.com/b.jpg");
        assertThat(ColorSplit.parts(new ImportedItem("P", brand, "Сукня", 100, "https://x.example.com/p.jpg",
            "https://x.example.com/p", true, List.of(), List.of(), null, null)))
            .extracting(ColorSplit.Part::modelKey).containsExactly((String) null);
    }

    // ---------- storing and GET /api/feed ----------

    @Test
    void eachColourIsACardAndTheFeedListsTheModelsColours() throws Exception {
        ImportedItem product = withBrand(merchant(
            item("G5", "S", "блакитний", "blue", "in_stock"),
            item("G5", "S", "жовтий", "yellow", "in_stock"),
            item("G5", "M", "жовтий", "yellow", "in_stock")).items().getFirst());
        sync.apply(sourceId, CatalogSyncTest.complete(product));

        UUID blue = idOf("G5");
        UUID yellow = idOf(ColorSplit.colorId("G5", "жовтий"));
        Map<String, Object> blueCard = feedCard(blue);
        Map<String, Object> yellowCard = feedCard(yellow);

        assertThat(blueCard.get("modelKey")).isNotNull().isEqualTo(yellowCard.get("modelKey"));
        assertThat(yellowCard.get("photoUrl")).isEqualTo("https://shop.example.com/yellow.jpg");
        assertThat(yellowCard.get("productUrl")).isEqualTo("https://shop.example.com/store/yellow");
        List<Map<String, Object>> colors = (List<Map<String, Object>>) yellowCard.get("modelColors");
        // The contract's field names (api.md §2.2 «modelColors»).
        assertThat(colors.getFirst()).containsOnlyKeys("colorKey", "label", "hex", "productId", "photoUrl", "available");
        assertThat(colors).extracting(c -> c.get("colorKey")).containsExactly("блакитний", "жовтий");
        assertThat(colors).extracting(c -> c.get("productId")).containsExactly(blue.toString(), yellow.toString());
        assertThat(colors).extracting(c -> c.get("available")).containsOnly(true);
        assertThat(colors.get(1).get("photoUrl")).isEqualTo("https://shop.example.com/yellow.jpg");
        assertThat((List<?>) yellowCard.get("colors")).hasSize(1);
    }

    @Test
    void aColourSoldOutIsListedNotAvailableWithItsOwnData() throws Exception {
        ImportedItem product = withBrand(merchant(
            item("G6", "S", "чорний", "black", "in_stock"),
            item("G6", "S", "жовтий", "yellow", "out_of_stock")).items().getFirst());
        sync.apply(sourceId, CatalogSyncTest.complete(product));

        Map<String, Object> black = feedCard(idOf("G6"));
        assertThat(feedIds()).doesNotContain(idOf(ColorSplit.colorId("G6", "жовтий")).toString());
        List<Map<String, Object>> colors = (List<Map<String, Object>>) black.get("modelColors");
        Map<String, Object> yellow = colors.get(1);
        assertThat(yellow.get("available")).isEqualTo(false);
        assertThat(yellow.get("name")).isEqualTo("Жіноча бавовняна футболка жовтий");
        assertThat(yellow.get("priceUah")).isEqualTo(800);
        assertThat(yellow.get("photoUrl")).isEqualTo("https://shop.example.com/yellow.jpg");
    }

    @Test
    void separateCardsNamedByTheirColourAreOneModelUnlessTwoShareAColour() throws Exception {
        sync.apply(sourceId, CatalogSyncTest.complete(
            card("N1", "Футболка базова чорна", "чорний"),
            card("N2", "Футболка базова біла", "білий"),
            card("N3", "Сорочка бежева", "бежевий"),
            card("N4", "Сорочка бежева", "бежевий")));

        Map<String, Object> black = feedCard(idOf("N1"));
        assertThat(black.get("modelKey")).isNotNull().isEqualTo(feedCard(idOf("N2")).get("modelKey"));
        assertThat((List<Map<String, Object>>) black.get("modelColors")).extracting(c -> c.get("label"))
            .containsExactly("чорний", "білий");
        // Two different shirts with one name and colour: never mixed up.
        assertThat(feedCard(idOf("N3"))).doesNotContainKeys("modelKey", "modelColors");
        assertThat(jdbc.sql("SELECT model_key FROM products WHERE source_id = :s AND external_id = 'N3'")
            .param("s", sourceId).query(String.class).single()).isEqualTo("n:сорочка");
    }

    @Test
    void theCapCountsAProductSplitByColourOnce() {
        ImportedItem product = withBrand(merchant(item("G7", "S", "жовтий", "y7", "in_stock"),
            item("G7", "S", "синій", "b7", "in_stock")).items().getFirst());
        sync.apply(sourceId, CatalogSyncTest.complete(product, card("P8", "Сукня", "червоний")));

        assertThat(jdbc.sql("""
                SELECT count(*) FROM products WHERE source_id = :s AND status = 'published'
                """).param("s", sourceId).query(Integer.class).single()).isEqualTo(3);
        assertThat(products.publishedImported(sourceId)).extracting(PublishedImport::externalId)
            .containsExactlyInAnyOrder("G7", "P8");

        // A cap of one product keeps or hides both colours of G7 together.
        products.hideImportedOverCap(sourceId, 1);
        List<String> left = jdbc.sql("""
                SELECT external_id FROM products WHERE source_id = :s AND status = 'published'
                """).param("s", sourceId).query(String.class).list();
        assertThat(java.util.Set.copyOf(left)).isIn(java.util.Set.of("P8"),
            java.util.Set.of("G7", ColorSplit.colorId("G7", "синій")));
    }

    // ---------- helpers ----------

    private ImportedItem withBrand(ImportedItem item) {
        return new ImportedItem(item.externalId(), brand, item.name(), item.priceUah(), item.photoUrl(),
            item.productUrl(), item.available(), item.sizes(), item.colors(), item.material(), item.description(),
            item.sourceCategories(), item.colorVariants());
    }

    private ImportedItem card(String id, String name, String color) {
        return new ImportedItem(id, brand, name, 1000, "https://shop.example.com/" + id + ".jpg",
            "https://shop.example.com/" + id, true, List.of(new ProductSize("S", true)),
            ImportText.colors(color), null, null);
    }

    private static MerchantFeed.Parsed merchant(String... items) {
        String feed = "<rss xmlns:g=\"http://base.google.com/ns/1.0\"><channel>" + String.join("", items)
            + "</channel></rss>";
        try {
            return MerchantFeed.parse(new ByteArrayInputStream(feed.getBytes(StandardCharsets.UTF_8)), 50, 50, false,
                (b, type) -> "Бренд");
        } catch (java.io.IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String item(String group, String size, String color, String photo, String availability) {
        return """
            <item><g:id>%1$s-%2$s-%3$s</g:id><g:item_group_id>%1$s</g:item_group_id>
            <g:title>Жіноча бавовняна футболка %3$s</g:title>
            <g:link>https://shop.example.com/store/%4$s</g:link>
            <g:image_link>https://shop.example.com/%4$s.jpg</g:image_link>
            <g:price>800 UAH</g:price><g:availability>%5$s</g:availability>
            <g:size>%2$s</g:size><g:color>%3$s</g:color></item>
            """.formatted(group, size, color, photo, availability);
    }

    private UUID idOf(String externalId) {
        return jdbc.sql("SELECT id FROM products WHERE source_id = :s AND external_id = :e")
            .param("s", sourceId).param("e", externalId).query(UUID.class).single();
    }

    private List<String> feedIds() throws Exception {
        String json = mvc.perform(get("/api/feed?limit=1000")).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        return JsonPath.read(json, "$.items[*].id");
    }

    private Map<String, Object> feedCard(UUID id) throws Exception {
        String json = mvc.perform(get("/api/feed?limit=1000")).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        List<Map<String, Object>> cards = JsonPath.read(json, "$.items[?(@.id=='" + id + "')]");
        assertThat(cards).as("card %s in the feed", id).hasSize(1);
        return cards.getFirst();
    }
}
