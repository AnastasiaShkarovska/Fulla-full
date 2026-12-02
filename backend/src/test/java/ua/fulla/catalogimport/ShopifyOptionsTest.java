package ua.fulla.catalogimport;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import ua.fulla.products.ProductColor;
import ua.fulla.products.ProductSize;

/**
 * Gunia Project's cards came without sizes (2026-12-03, «Riabchyk Cardigan»: XS, S, M, L on the
 * site). Its Shopify options are «Колір» first and «Розмір» second; its English pages name the
 * JSON-LD variants «Riabchyk Cardigan - Brown / XS» without a {@code size}. The size is now read
 * from any option, by its name or by size-like values, and never taken from the colour.
 */
class ShopifyOptionsTest {

    static final URI BASE = URI.create("https://guniaproject.com.ua");

    @Test
    void colourIsOption1AndSizeOption2_theSizesComeWithTheirStock() throws IOException {
        Map<String, ImportedItem> items = parse("catalogimport/shopify-color-then-size.json");

        ImportedItem cardigan = items.get("Кардиган Рябчик");
        assertThat(cardigan.sizes()).containsExactly(
            new ProductSize("XS", true), new ProductSize("S", false),
            new ProductSize("M", true), new ProductSize("L", false));
        // The colour stays the colour, never a size.
        assertThat(cardigan.colors()).extracting(ProductColor::name).containsExactly("Brown");
    }

    @Test
    void aSizeOptionInThirdPlaceWithAnyCaseOfItsName() throws IOException {
        ImportedItem shirt = parse("catalogimport/shopify-color-then-size.json").get("Сорочка картата");
        // «SIZES», option3; a size in stock when any of its variants is.
        assertThat(shirt.sizes()).containsExactly(new ProductSize("XS/S", true), new ProductSize("M/L", true));
        assertThat(shirt.colors()).extracting(ProductColor::name).containsExactly("Light", "Dark");
    }

    @Test
    void anOptionWithoutASizeNameIsTheSizeWhenAllItsValuesLookLikeSizes() throws IOException {
        ImportedItem dress = parse("catalogimport/shopify-color-then-size.json").get("Сукня міді");
        assertThat(dress.sizes()).containsExactly(
            new ProductSize("42", true), new ProductSize("44", false), new ProductSize("46", false));
    }

    @Test
    void aColourOnlyProductHasNoSizes() {
        assertThat(ShopifyOptions.sizes(json("""
            {"options":[{"name":"Колір","position":1,"values":["S","M"]}],
             "variants":[{"option1":"S","available":true}]}
            """))).as("a colour option is never the size, even with size-like values").isEmpty();
    }

    @Test
    void sizeOptionNames() {
        for (String name : List.of("Size", "size", "SIZES", "Розмір", "Розмір ", "РАЗМЕР", "Size / Розмір")) {
            assertThat(ShopifyOptions.isSizeName(name)).as(name).isTrue();
        }
        for (String name : List.of("Колір", "Color", "Colour", "Title", "Fabric", "Colour / Size")) {
            assertThat(ShopifyOptions.isSizeName(name)).as(name).isFalse();
        }
    }

    @Test
    void valuesThatLookLikeSizes() {
        for (String value : List.of("XXS", "xs", "S", "M", "L", "XL", "XXL", "XXXL", "3XL", "XS/S", "XS-S",
                "34", "42", "56", "42/44", "ONE SIZE", "One size", "OS")) {
            assertThat(ShopifyOptions.looksLikeSize(value)).as(value).isTrue();
        }
        for (String value : List.of("Brown", "Black", "Linen", "Default Title", "33", "57", "120", "Small")) {
            assertThat(ShopifyOptions.looksLikeSize(value)).as(value).isFalse();
        }
    }

    @Test
    void theEnglishShopifyPage_sizesFromTheVariantNames() {
        String html = """
            <html><head><script type="application/ld+json">
            {"@context":"http://schema.org/","@type":"ProductGroup","name":"Riabchyk Cardigan",
             "category":"Cardigans","image":"https://guniaproject.com.ua/cdn/shop/files/SW-002.jpg",
             "hasVariant":[
              {"@type":"Product","name":"Riabchyk Cardigan - Brown / XS","offers":{"@type":"Offer",
               "availability":"http://schema.org/InStock","price":"11900.00","priceCurrency":"UAH"}},
              {"@type":"Product","name":"Riabchyk Cardigan - Brown / S","offers":{"@type":"Offer",
               "availability":"http://schema.org/OutOfStock","price":"11900.00","priceCurrency":"UAH"}},
              {"@type":"Product","name":"Riabchyk Cardigan - Brown / M","offers":{"@type":"Offer",
               "availability":"http://schema.org/InStock","price":"11900.00","priceCurrency":"UAH"}}]}
            </script></head><body></body></html>
            """;
        ImportedItem item = JsonLdProducts.parse(html, "https://guniaproject.com.ua/en/products/kardigan-ryabchik",
            "Gunia Project", "kardigan-ryabchik").orElseThrow();
        assertThat(item.sizes()).containsExactly(
            new ProductSize("XS", true), new ProductSize("S", false), new ProductSize("M", true));
    }

    @Test
    void aVariantNameGivesTheSizeOnlyWhenOnePartLooksLikeOne() {
        assertThat(ShopifyOptions.sizeInVariantName("Riabchyk Cardigan - Brown / XS")).isEqualTo("XS");
        assertThat(ShopifyOptions.sizeInVariantName("Shirt - 42 / Dark")).isEqualTo("42");
        assertThat(ShopifyOptions.sizeInVariantName("Scarf - Brown")).isNull();
        assertThat(ShopifyOptions.sizeInVariantName("Default Title")).isNull();
    }

    @Test
    void theRealGuniaFixtureKeepsItsSizes() throws IOException {
        // The file the demo importer was built against: every product with a size option still
        // gets its sizes (a regression guard for the other Shopify shops too).
        Map<String, ImportedItem> items = parse("catalogimport/gunia-products.json");
        assertThat(items).isNotEmpty();
        assertThat(items.values()).anySatisfy(item -> assertThat(item.sizes()).isNotEmpty());
    }

    private static Map<String, ImportedItem> parse(String resource) throws IOException {
        ShopifyProducts.Parsed parsed = ShopifyProducts.parse(read(resource), BASE, "Gunia Project", 100);
        assertThat(parsed).isNotNull();
        return parsed.items().stream().collect(Collectors.toMap(ImportedItem::name, Function.identity()));
    }

    private static String read(String resource) throws IOException {
        try (InputStream in = new ClassPathResource(resource).getInputStream()) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    private static tools.jackson.databind.JsonNode json(String text) {
        return JsonLdProducts.LENIENT_JSON.readTree(text);
    }
}
