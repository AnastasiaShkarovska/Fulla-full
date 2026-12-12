package ua.fulla.catalogimport;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.Test;
import ua.fulla.catalogimport.CsvProducts.Column;
import ua.fulla.catalogimport.CsvProducts.Problem;
import ua.fulla.catalogimport.CsvProducts.RowError;
import ua.fulla.products.Sale;

/**
 * «Знижки й акції»: the shop's own sale comes with the import — Shopify {@code compare_at_price},
 * a Merchant feed's {@code g:price} next to {@code g:sale_price}, a YML {@code oldprice} — and the
 * CSV file's «Стара ціна» / «Акція до». An old price that isn't higher is dropped.
 */
class ImportOldPriceTest {

    @Test
    void shopifyCompareAtPriceIsTheOldPrice() {
        String json = """
            {"products":[{"title":"Сукня лляна","handle":"dress","product_type":"Сукні","body_html":"",
              "images":[{"src":"https://cdn.shopify.com/a.jpg"}],
              "variants":[{"id":1,"price":"1500.00","compare_at_price":"2000.00","available":true,"option1":"S"}],
              "options":[{"name":"Розмір","position":1}]},
             {"title":"Сукня міді","handle":"midi","product_type":"Сукні","body_html":"",
              "images":[{"src":"https://cdn.shopify.com/b.jpg"}],
              "variants":[{"id":2,"price":"1500.00","compare_at_price":"1500.00","available":true,"option1":"S"}],
              "options":[{"name":"Розмір","position":1}]}]}
            """;
        List<ImportedItem> items = ShopifyProducts.parse(json, URI.create("https://shop.example.com"), "Бренд", 10)
            .items();
        assertThat(items).extracting(ImportedItem::priceUah).containsExactly(1500, 1500);
        assertThat(items).extracting(ImportedItem::oldPriceUah).containsExactly(2000, null);
    }

    @Test
    void aMerchantFeedPriceNextToASalePriceIsTheOldPrice() throws Exception {
        String feed = """
            <rss xmlns:g="http://base.google.com/ns/1.0"><channel>
            <item><g:id>D1</g:id><g:title>Сукня лляна</g:title>
            <g:link>https://shop.example.com/d1</g:link><g:image_link>https://shop.example.com/d1.jpg</g:image_link>
            <g:price>2000 UAH</g:price><g:sale_price>1500 UAH</g:sale_price><g:availability>in_stock</g:availability></item>
            <item><g:id>D2</g:id><g:title>Сукня міді</g:title>
            <g:link>https://shop.example.com/d2</g:link><g:image_link>https://shop.example.com/d2.jpg</g:image_link>
            <g:price>1800 UAH</g:price><g:availability>in_stock</g:availability></item>
            </channel></rss>""";
        List<ImportedItem> items = MerchantFeed.parse(new ByteArrayInputStream(feed.getBytes(StandardCharsets.UTF_8)),
            50, 50, false, (brand, type) -> "Бренд").items();
        assertThat(items).extracting(ImportedItem::priceUah).containsExactly(1500, 1800);
        assertThat(items).extracting(ImportedItem::oldPriceUah).containsExactly(2000, null);
    }

    @Test
    void aYmlOldpriceIsTheOldPrice() throws Exception {
        String yml = """
            <yml_catalog><shop><currencies><currency id="UAH" rate="1"/></currencies>
            <categories><category id="1">Сукні</category></categories><offers>
            <offer id="1" available="true"><price>1500</price><oldprice>2000</oldprice><currencyId>UAH</currencyId>
              <categoryId>1</categoryId><name>Сукня лляна</name><url>https://shop.example.com/1</url>
              <picture>https://shop.example.com/1.jpg</picture></offer>
            </offers></shop></yml_catalog>""";
        List<ImportedItem> items = YmlFeed.parse(new ByteArrayInputStream(yml.getBytes(StandardCharsets.UTF_8)), 50,
            (brand, path) -> "Бренд").items();
        assertThat(items).extracting(ImportedItem::oldPriceUah).containsExactly(2000);
    }

    @Test
    void theCsvSaleEndIsADateThatNeedsAnOldPrice() {
        CsvProducts.Header header = CsvProducts.header(new CsvTable.Row(1, java.util.Arrays.stream(Column.values())
            .map(c -> c.title).toList()));
        CsvProducts.Result ok = CsvProducts.row(header, new CsvTable.Row(2, row("2000", "2026-12-15")));
        assertThat(ok.errors()).isEmpty();
        assertThat(ok.valid().saleEndsAt()).isEqualTo(Sale.endOf(java.time.LocalDate.of(2026, 12, 15)));
        assertThat(CsvProducts.row(header, new CsvTable.Row(3, row("2000", "15.12.2026"))).valid().saleEndsAt())
            .isEqualTo(Sale.endOf(java.time.LocalDate.of(2026, 12, 15)));
        assertThat(CsvProducts.row(header, new CsvTable.Row(4, row("", "2026-12-15"))).errors())
            .containsExactly(new RowError(4, "Акція до", Problem.BAD_SALE_END));
        assertThat(CsvProducts.row(header, new CsvTable.Row(5, row("2000", "скоро"))).errors())
            .containsExactly(new RowError(5, "Акція до", Problem.BAD_SALE_END));
    }

    /** One row in the template's column order: the price 1500, the given old price and sale end. */
    private static List<String> row(String oldPrice, String saleEnd) {
        return List.of("A-1", "Сукня", "", "сукні", "1500", oldPrice, "", "", "", "https://brand.example/a",
            "https://cdn.example/a.jpg", "", "", "", "", saleEnd);
    }
}
