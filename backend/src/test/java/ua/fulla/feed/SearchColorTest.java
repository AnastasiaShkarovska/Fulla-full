package ua.fulla.feed;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.util.List;
import java.util.Set;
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
 * A colour in the search query («синій», «сині джинси», «темно-синій») finds the cards where it
 * is the MAIN colour: in the name, or the first colour of the card. A card that only also comes
 * in it («Футболка рожева» with a blue variant) is not found; a card whose main colour can't be
 * told comes after the sure ones. Every card has a made-up word (`tag`, new for every test) in its
 * name, and so has every query: it sees only this test's cards in the shared database.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class SearchColorTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    ProductService products;

    /** A made-up word in every card's name and every query: only this run's cards match. */
    String tag;
    UUID pinkTee;
    UUID blueHoodie;
    UUID jeans;
    UUID navyDress;
    UUID whiteShirtAlsoBlue;

    @BeforeEach
    void catalogue() {
        String code = "c-" + UUID.randomUUID().toString().substring(0, 8);
        tag = "zq" + code.substring(2);
        UUID source = jdbc.sql("INSERT INTO catalog_sources (code, base_url) VALUES (:c, :u) RETURNING id")
            .param("c", code).param("u", "https://" + code + ".example.com").query(UUID.class).single();
        UUID brand = jdbc.sql("INSERT INTO source_brands (source_id, name) VALUES (:s, :n) RETURNING id")
            .param("s", source).param("n", "Колір Тест").query(UUID.class).single();
        // Sold in several colours, pink on the photo and in the name.
        pinkTee = card(source, brand, "Футболка рожева " + tag, 900, "tops", "рожевий", "синій");
        blueHoodie = card(source, brand, "Худі синє " + tag, 1500, "knitwear", "синій");
        // No colour in the name: its first colour is the main one.
        jeans = card(source, brand, "Джинси прямі " + tag, 2400, "trousers", "синій");
        navyDress = card(source, brand, "Сукня темно-синя " + tag, 2100, "dresses", "темно-синій");
        // No colour in the name, white first, blue only as another variant: can't tell. The
        // cheapest, so «Спочатку дешевші» would put it first if the groups were mixed.
        whiteShirtAlsoBlue = card(source, brand, "Сорочка класична " + tag, 500, "shirts", "білий", "синій");
    }

    private UUID card(UUID source, UUID brand, String name, int price, String category, String... colors) {
        return products.upsertImported(new ImportedCard(source, brand, UUID.randomUUID().toString(), name, price,
            "https://cdn.example.com/" + price + ".jpg", "https://shop.example.com/" + UUID.randomUUID(), true,
            List.of(new ProductSize("M", true)),
            java.util.Arrays.stream(colors).map(c -> new ProductColor(c, null)).toList(), "бавовна", null,
            ProductCategory.fromKey(category).orElseThrow(), ProductGender.UNISEX));
    }

    private record Result(List<String> ids, int totalItems) {}

    private Result search(String q, String sort) throws Exception {
        String json = mvc.perform(get("/api/search").param("q", q).param("sort", sort).param("pageSize", "60"))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        List<String> ids = JsonPath.read(json, "$.items[*].id");
        int total = JsonPath.read(json, "$.totalItems");
        return new Result(ids, total);
    }

    private static String s(UUID id) {
        return id.toString();
    }

    @Test
    void aPinkTeeWithABlueVariantIsNotFoundByBlue() throws Exception {
        Result blue = search(tag + " синій", "price_asc");
        assertThat(blue.ids()).doesNotContain(s(pinkTee));
        assertThat(search(tag + " рожева", "price_asc").ids()).contains(s(pinkTee));
    }

    @Test
    void aBlueHoodieIsFoundInEveryFormOfTheWord() throws Exception {
        for (String q : List.of(tag + " синій", tag + " синє", tag + " синя", tag + " сині", tag + " синю",
                "синє худі " + tag)) {
            assertThat(search(q, "price_asc").ids()).as(q).contains(s(blueHoodie));
        }
    }

    @Test
    void blueJeansFindTheJeansOfThatColour() throws Exception {
        // (The other blue cards may come too: the whole query is typo-tolerant, and this test's
        // made-up word in every name makes the texts look alike. The colour rule is what is
        // checked: the pink tee with a blue variant never comes.)
        List<String> ids = search("сині джинси " + tag, "price_asc").ids();
        assertThat(ids).contains(s(jeans)).doesNotContain(s(pinkTee));
    }

    @Test
    void blueFindsNavyButNavyFindsOnlyNavy() throws Exception {
        assertThat(search(tag + " синій", "price_asc").ids()).contains(s(blueHoodie), s(jeans), s(navyDress));
        assertThat(search(tag + " темно-синій", "price_asc").ids())
            .contains(s(navyDress)).doesNotContain(s(blueHoodie), s(jeans), s(pinkTee));
    }

    @Test
    void cardsWhoseMainColourCantBeToldComeAfterTheSureOnesInEveryOrder() throws Exception {
        Set<String> sure = Set.of(s(blueHoodie), s(jeans), s(navyDress));
        for (String sort : List.of("price_asc", "price_desc", "newest", "random")) {
            String q = tag + " синій";
            List<String> ids = sort.equals("random")
                ? JsonPath.read(mvc.perform(get("/api/search").param("q", q).param("sort", sort).param("seed", "7")
                    .param("pageSize", "60")).andReturn().getResponse().getContentAsString(), "$.items[*].id")
                : search(q, sort).ids();
            assertThat(ids).as(sort).containsExactlyInAnyOrderElementsOf(
                List.of(s(blueHoodie), s(jeans), s(navyDress), s(whiteShirtAlsoBlue)));
            assertThat(ids.subList(0, 3)).as(sort).containsExactlyInAnyOrderElementsOf(sure);
            assertThat(ids.get(3)).as(sort).isEqualTo(s(whiteShirtAlsoBlue));
        }
        // Inside the sure group, the chosen order still applies.
        List<String> cheapFirst = search(tag + " синій", "price_asc").ids();
        assertThat(cheapFirst.subList(0, 3)).containsExactly(s(blueHoodie), s(navyDress), s(jeans));
    }

    @Test
    void theCountIsWhatIsShown() throws Exception {
        Result blue = search(tag + " синій", "price_asc");
        assertThat(blue.totalItems()).isEqualTo(blue.ids().size()).isEqualTo(4);
        Result all = search(tag, "price_asc");
        assertThat(all.totalItems()).isEqualTo(all.ids().size()).isEqualTo(5);
    }

    // ---------- the colour words (no database) ----------

    @Test
    void colourWordsInEveryGenderNumberAndCaseButNotThings() {
        for (String word : List.of("синій", "синя", "синє", "сині", "синю", "синього", "синіх", "синім")) {
            assertThat(ColorFamily.named(word)).as(word).containsExactly("blue");
        }
        assertThat(ColorFamily.named("Футболка рожева")).containsExactly("pink");
        assertThat(ColorFamily.named("бежевий светр")).containsExactly("beige");
        assertThat(ColorFamily.named("темно-синій")).containsExactly("navy");
        assertThat(ColorFamily.named("Сукня темно-синя")).containsExactly("navy");
        assertThat(ColorFamily.named("світло-синя сорочка")).containsExactly("light-blue");
        assertThat(ColorFamily.named("чорні джинси")).containsExactly("black");
        assertThat(ColorFamily.named("black dress")).containsExactly("black");
        for (String thing : List.of("джинси", "джинсова куртка", "білизна", "синтетика", "сережки", "серце",
                "сукня з принтом", "худі оверсайз")) {
            assertThat(ColorFamily.named(thing)).as(thing).isEmpty();
        }
    }
}
