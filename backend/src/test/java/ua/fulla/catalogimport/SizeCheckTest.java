package ua.fulla.catalogimport;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.jsoup.Jsoup;
import org.junit.jupiter.api.Test;
import ua.fulla.products.ProductSize;

/** The dev size check without the network: saved pages of the two reported examples. */
class SizeCheckTest {

    static final String JEANS = "https://vsisvoi.ua/store/sinij-tmp-068-115-489858";
    static final String SHORTS = "https://gepur.com/uk/product/shorty-37240";

    @Test
    void vsiSvoiPageShowsAllFourSizesOfTheMinnimJeansInStock() {
        List<ProductSize> site = SizeCheck.vsiSvoiPageSizes(Jsoup.parse(Fixtures.text("vsisvoi-product-sizes.html"), JEANS));

        assertThat(site).containsExactly(
            new ProductSize("26", true), new ProductSize("28", true), // «Залишилось 3 шт»
            new ProductSize("30", true), new ProductSize("32", true));
    }

    @Test
    void theOldCardOfTheJeansMisses32() {
        List<ProductSize> ours = List.of(new ProductSize("30", true), new ProductSize("28", true), new ProductSize("26", true));
        List<ProductSize> site = SizeCheck.vsiSvoiPageSizes(Jsoup.parse(Fixtures.text("vsisvoi-product-sizes.html"), JEANS));

        assertThat(SizeCheck.differences(ours, site)).containsExactly("немає в нас: 32");
    }

    @Test
    void aSoldOutOrDisabledSizeOnTheVsiSvoiPageIsNotAvailable() {
        String html = """
            <div class="vals">
              <label class="js-size-value" data-availability="Немає в наявності"><input name="size"><div class="size">S</div></label>
              <label class="js-size-value" data-availability="В наявності"><input name="size" disabled><div class="size">M</div></label>
              <label class="js-size-value" data-availability="Залишилось 1 шт"><input name="size"><div class="size">L</div></label>
            </div>
            """;
        assertThat(SizeCheck.vsiSvoiPageSizes(Jsoup.parse(html))).containsExactly(
            new ProductSize("S", false), new ProductSize("M", false), new ProductSize("L", true));
        assertThat(SizeCheck.vsiSvoiPageSizes(Jsoup.parse("<p>no sizes</p>"))).isNull();
    }

    @Test
    void gepurShortsCardImportedBeforeTheSizeReaderHadNoSizes() {
        List<ProductSize> site = JsonLdProducts.parse(Fixtures.text("gepur-product-sizes.html"), SHORTS, "Gepur",
            "/uk/product/shorty-37240").orElseThrow().sizes();

        assertThat(SizeCheck.differences(List.of(), site)).containsExactly(
            "немає в нас: XS (на сайті недоступний), S (на сайті недоступний), M (на сайті недоступний), L");
        assertThat(SizeCheck.differences(site, site)).isEmpty();
    }

    @Test
    void stockDifferencesAndExtraSizesAreReportedLabelsWithoutCase() {
        List<ProductSize> ours = List.of(new ProductSize("xs", true), new ProductSize("M", true), new ProductSize("XL", true));
        List<ProductSize> site = List.of(new ProductSize("XS", true), new ProductSize("M", false));

        assertThat(SizeCheck.differences(ours, site)).containsExactly("немає на сайті: XL", "M: у нас є, на сайті немає");
        assertThat(SizeCheck.format(site)).isEqualTo("XS ✓, M ✗");
        assertThat(SizeCheck.format(List.of())).isEqualTo("—");
        assertThat(SizeCheck.format(null)).isEqualTo("не прочитано");
    }

    @Test
    void shopifyProductJsGivesTheSizeOptionWithItsStock() {
        String json = """
            {"handle":"kardigan","options":[{"name":"Колір","position":1},{"name":"Розмір","position":2}],
             "variants":[{"option1":"Бордо","option2":"S","available":false},
                         {"option1":"Бордо","option2":"M","available":true},
                         {"option1":"Сірий","option2":"S","available":true}]}
            """;
        assertThat(SizeCheck.shopifyProductJsSizes(json)).containsExactly(
            new ProductSize("S", true), new ProductSize("M", true));
        assertThat(SizeCheck.shopifyProductJsSizes("{\"options\":[\"Size\"],\"variants\":[{\"option1\":\"L\",\"available\":false}]}"))
            .containsExactly(new ProductSize("L", false));
        assertThat(SizeCheck.shopifyProductJsSizes("<html>")).isNull();
    }

    @Test
    void wooCommerceSizesComeFromTheSizeAttributeWithTheProductsStock() {
        String url = "https://mamakazala.com.ua/product/futbolka-rubikon/";
        ImportedItem tee = JsonLdProducts.parse(Fixtures.text("mamakazala-product.html"), url, "Mamakazala",
            "/product/futbolka-rubikon").orElseThrow();

        assertThat(tee.sizes()).containsExactly(
            new ProductSize("L", true), new ProductSize("M", true), new ProductSize("S", true), new ProductSize("XL", true));
        assertThat(tee.available()).isTrue();
    }
}
