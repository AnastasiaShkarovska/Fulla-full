package ua.fulla.catalogimport;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.util.Map;
import java.util.function.BinaryOperator;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import ua.fulla.products.ProductColor;
import ua.fulla.products.ProductSize;

/** Rozetka / Prom YML feeds (ADR-0017, addendum 2026-12-02 (2)): saved samples, no network. */
class YmlFeedTest {

    /** A brand's own feed: every card is the brand's, whatever {@code vendor} says. */
    static final BinaryOperator<String> BRAND = (vendor, path) -> "Тестовий бренд";

    static MerchantFeed.Parsed parse(String fixture) throws IOException {
        return YmlFeed.parse(Fixtures.stream(fixture), Integer.MAX_VALUE, BRAND);
    }

    static Map<String, ImportedItem> byId(MerchantFeed.Parsed parsed) {
        return parsed.items().stream().collect(Collectors.toMap(ImportedItem::externalId, item -> item));
    }

    @Test
    void ordinaryFeedNameUaDescriptionUaPriceFirstPictureCategoryPath() throws IOException {
        MerchantFeed.Parsed parsed = parse("yml-feed.xml");
        ImportedItem dress = byId(parsed).get("101");

        assertThat(dress.name()).as("name_ua before name").isEqualTo("Сукня лляна міді");
        assertThat(dress.priceUah()).isEqualTo(2400);
        assertThat(dress.photoUrl()).as("the first <picture>").isEqualTo("https://cdn.brand.example/dress-101-1.jpg");
        assertThat(dress.productUrl()).isEqualTo("https://brand.example/product/dress-101");
        assertThat(dress.available()).isTrue();
        assertThat(dress.brandName()).isEqualTo("Тестовий бренд");
        assertThat(dress.description()).as("description_ua, HTML to text").startsWith("Сукня з льону.")
            .doesNotContain("<");
        assertThat(dress.material()).isEqualTo("100% льон");
        assertThat(dress.colors()).extracting(ProductColor::name).containsExactly("бежевий");
        assertThat(dress.sourceCategories()).as("the full path of <categories>, then its last level")
            .containsExactly("Жінкам › Одяг › Сукні", "Сукні");

        // 1 299.50 → 1 300 (half up); «name» without name_ua.
        ImportedItem blouse = byId(parsed).get("102");
        assertThat(blouse.priceUah()).isEqualTo(1300);
        assertThat(blouse.name()).isEqualTo("Блуза шовкова біла");
    }

    @Test
    void reportCountsTheFeedAndTheReasonsSomethingWasNotImported() throws IOException {
        MerchantFeed.Parsed parsed = parse("yml-feed.xml");

        assertThat(parsed.items()).extracting(ImportedItem::externalId).containsExactly("101", "102");
        // The bag is not clothing; the dress with an http:// photo has no usable photo.
        assertThat(parsed.report()).isEqualTo(new MerchantFeed.Report(4, 1, 0, 0, 1, 0, "yml_catalog"));
        assertThat(parsed.skipped()).isEqualTo(2);
        assertThat(parsed.links()).hasSize(4);
    }

    @Test
    void windows1251FeedIsReadWithItsDeclaredEncoding() throws IOException {
        ImportedItem sweater = byId(parse("yml-feed-cp1251.xml")).get("201");

        assertThat(sweater.name()).isEqualTo("Светр в'язаний з горловиною «Їжачок»");
        assertThat(sweater.description()).isEqualTo("Тепла ґудзикова модель, є розмір S–L.");
        assertThat(sweater.sourceCategories()).first().isEqualTo("Жіночий одяг › Светри та кардигани");
        assertThat(sweater.sizes()).extracting(ProductSize::label).containsExactly("S");
    }

    @Test
    void offersWithOneGroupIdAreOneCardWithEverySizeAndColour() throws IOException {
        MerchantFeed.Parsed parsed = parse("yml-feed-groups.xml");

        assertThat(parsed.items()).extracting(ImportedItem::externalId).containsExactly("301", "999");
        ImportedItem trousers = byId(parsed).get("301");
        // «Розмір» / «Размер» / «Size»; each size as available as its own offer (M: available="false",
        // L: quantity_in_stock 0); the exact stock (3) where the feed gives one.
        assertThat(trousers.sizes()).containsExactly(
            new ProductSize("S", true, 3), new ProductSize("M", false, null), new ProductSize("L", false, null));
        assertThat(trousers.available()).as("S is in stock").isTrue();
        assertThat(trousers.colors()).extracting(ProductColor::name).containsExactly("чорний", "сірий");
        assertThat(parsed.report().total()).as("two products, four offers").isEqualTo(2);
        assertThat(byId(parsed).get("999").sizes()).extracting(ProductSize::label).containsExactly("One size");
    }

    @Test
    void onlyHryvniaPricesAreTaken() throws IOException {
        MerchantFeed.Parsed parsed = parse("yml-feed-usd.xml");

        assertThat(parsed.items()).extracting(ImportedItem::externalId).containsExactly("402");
        assertThat(parsed.report().notUah()).isEqualTo(1);
    }

    @Test
    void soldOutOffersAreReadAsNotAvailable() throws IOException {
        Map<String, ImportedItem> items = byId(parse("yml-feed-unavailable.xml"));

        assertThat(items.get("501").available()).as("available=\"false\"").isFalse();
        assertThat(items.get("502").available()).as("stock_quantity 0").isFalse();
        assertThat(items.get("503").available()).isTrue();
    }

    @Test
    void categoryPathFollowsParentsAndSurvivesALoop() {
        assertThat(YmlFeed.categoryPath(null, Map.of())).isNull();
        assertThat(YmlFeed.categoryPath("9", Map.of())).as("unknown id").isNull();
        // A broken tree (a parent loop) still ends.
        Map<String, YmlFeed.Category> loop = Map.of(
            "1", new YmlFeed.Category("А", "2"),
            "2", new YmlFeed.Category("Б", "1"));
        assertThat(YmlFeed.categoryPath("1", loop)).isEqualTo("Б › А");
    }
}
