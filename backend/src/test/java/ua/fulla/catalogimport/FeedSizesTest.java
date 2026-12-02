package ua.fulla.catalogimport;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import ua.fulla.products.ProductSize;

/**
 * The sizes of a Google Merchant feed whose items of one product are far apart, as in the real
 * Всі. Свої feed (saved copy, no network): «Джинси прямі MINNIM» 047-130-0039 lists 26, 28, 30 at
 * the top and 32 a thousand items later. Before, the reader stopped at the product cap and the
 * card had 26, 28, 30 only.
 */
class FeedSizesTest {

    static Map<String, ImportedItem> parse(int maxProducts) throws IOException {
        List<ImportedItem> items = VsiSvoiFeedImporter.parse(Fixtures.stream("vsisvoi-feed-split-groups.xml"), maxProducts);
        return items.stream().collect(Collectors.toMap(ImportedItem::externalId, Function.identity()));
    }

    @Test
    void aSizeListedFarDownTheFeedJoinsItsProduct() throws IOException {
        ImportedItem jeans = parse(50).get("047-130-0039");

        assertThat(jeans.name()).isEqualTo("Джинси прямі");
        assertThat(jeans.sizes()).containsExactly(
            new ProductSize("30", true), new ProductSize("28", true), new ProductSize("26", true),
            new ProductSize("32", true));
    }

    @Test
    void sizesAfterTheProductCapStillJoinTheChosenProducts() throws IOException {
        // Two products fit: the jeans and the top. The dress and the jacket come after the cap;
        // the jeans' 32 and the top's XL come later still and are not lost.
        Map<String, ImportedItem> items = parse(2);

        assertThat(items).containsOnlyKeys("047-130-0039", "233-848-0015");
        assertThat(items.get("047-130-0039").sizes()).extracting(ProductSize::label).containsExactly("30", "28", "26", "32");
        assertThat(items.get("233-848-0015").sizes()).extracting(ProductSize::label).containsExactly("S", "M", "L", "XL");
    }

    @Test
    void everySizeIsKeptWithItsStockReadLikeEverySource() throws IOException {
        ImportedItem dress = parse(50).get("100-200-0009");

        // out_of_stock can't be ordered; preorder and backorder can (as schema.org PreOrder / BackOrder).
        assertThat(dress.sizes()).containsExactly(
            new ProductSize("S", false), new ProductSize("M", true), new ProductSize("L", true));
        assertThat(dress.available()).isTrue();
    }
}
