package ua.fulla.catalogimport;

import static org.assertj.core.api.Assertions.assertThat;

import org.jsoup.Jsoup;
import org.junit.jupiter.api.Test;
import ua.fulla.products.ProductSize;

/**
 * Sizes of a page whose JSON-LD has one Offer and no variants: Gepur keeps them, with their stock,
 * in the Next.js page data (NextDataSizes). Saved page, no network.
 */
class NextDataSizesTest {

    static final String SHORTS = "https://gepur.com/uk/product/shorty-37240";

    @Test
    void gepurShortsHaveOnlyLInStockLikeTheSite() {
        ImportedItem item = JsonLdProducts.parse(Fixtures.text("gepur-product-sizes.html"), SHORTS, "Gepur",
            "/uk/product/shorty-37240").orElseThrow();

        assertThat(item.sizes()).containsExactly(
            new ProductSize("XS", false),
            new ProductSize("S", false),
            new ProductSize("M", false),
            new ProductSize("L", true));
        assertThat(item.available()).isTrue();
        assertThat(item.name()).isEqualTo("Стильні шорти із екошкіри");
        assertThat(item.priceUah()).isEqualTo(999);
    }

    @Test
    void everySizeGreyedOutMeansTheProductIsSoldOutDespiteTheInStockOffer() {
        String html = Fixtures.text("gepur-product-sizes.html").replace("\\\"state_status\\\":1", "\\\"state_status\\\":2");
        ImportedItem item = JsonLdProducts.parse(html, SHORTS, "Gepur", "/uk/product/shorty-37240").orElseThrow();

        assertThat(item.sizes()).extracting(ProductSize::available).containsOnly(false);
        assertThat(item.available()).isFalse();
    }

    @Test
    void rangeLabelsAreUpperCasedAndUnknownStatusesAreNotInStock() {
        String html = """
            <html><body><script id="__NEXT_DATA__" type="application/json">
            {"props":{"pageProps":{"productPage":{"data":{"sizes":[
              {"label":"s-l","state_status":2},{"label":"xl-3xl","state_status":1},{"label":"4xl-6xl","state_status":7},
              {"label":"  ","state_status":1}]}}}}}
            </script></body></html>
            """;
        assertThat(NextDataSizes.read(Jsoup.parse(html))).containsExactly(
            new ProductSize("S-L", false),
            new ProductSize("XL-3XL", true),
            new ProductSize("4XL-6XL", false));
    }

    @Test
    void aPageWithoutTheDataOrWithBrokenDataHasNoSizes() {
        assertThat(NextDataSizes.read(Jsoup.parse(Fixtures.text("gepur-product.html")))).isEmpty();
        assertThat(NextDataSizes.read(Jsoup.parse(
            "<script id=\"__NEXT_DATA__\">{\"props\":{\"pageProps\":{\"productPage\":{\"data\":\"{not json\"}}}}</script>")))
            .isEmpty();
    }
}
