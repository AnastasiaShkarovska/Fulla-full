package ua.fulla.catalogimport;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import ua.fulla.catalogimport.CsvProducts.Column;
import ua.fulla.catalogimport.CsvProducts.Problem;
import ua.fulla.catalogimport.CsvProducts.RowError;
import ua.fulla.products.ProductCategory;
import ua.fulla.products.ProductSize;

/** The rules of one row of the brand's CSV file (ADR-0017 addendum (3)). */
class CsvProductsTest {

    private static final String HEADER = Arrays.stream(Column.values()).map(Column::templateTitle)
        .reduce((a, b) -> a + ";" + b).orElseThrow();

    private static CsvProducts.Header header() {
        return CsvProducts.header(new CsvTable.Row(1, List.of(HEADER.split(";", -1))));
    }

    /** A row of the template's 15 columns; the values in template order. */
    private static CsvProducts.Result row(int number, String... values) {
        String[] fields = Arrays.copyOf(values, Column.values().length);
        for (int i = 0; i < fields.length; i++) {
            fields[i] = fields[i] == null ? "" : fields[i];
        }
        return CsvProducts.row(header(), new CsvTable.Row(number, List.of(fields)));
    }

    private static final String PHOTO = "https://cdn.example/a.jpg";

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
        "1200|1200", "1 200|1200", "1200,00|1200", "1200.00|1200", "1 200,00|1200", "1.200|1200",
        "1,200|1200", "2 450 грн|2450", "  999 |999", "1 500|1500", "1000000|1000000", "₴700|700",
        "1200,0|1200"})
    void pricesInEveryUsualFormAreWholeHryvnias(String raw, int expected) {
        assertThat(CsvProducts.priceUah(raw)).isEqualTo(expected);
    }

    @ParameterizedTest
    @ValueSource(strings = {"1200,50", "0", "-5", "abc", "1000001", "12,3,4", "1 2 0 0,5", "1,20"})
    void pricesThatAreNotWholePositiveHryvniasAreRefused(String raw) {
        assertThat(CsvProducts.priceUah(raw)).isNull();
    }

    @Test
    void headerIsRecognisedWithoutStarsBracketsCaseAndCurrency() {
        assertThat(CsvProducts.headerKey("Ціна (грн)*")).isEqualTo("ціна");
        assertThat(CsvProducts.headerKey("ЦІНА, ГРН")).isEqualTo("ціна");
        assertThat(CsvProducts.headerKey("Стара ціна (грн)")).isEqualTo("стараціна");
        assertThat(CsvProducts.headerKey(" фото 1 ")).isEqualTo("фото1");

        CsvProducts.Header header = CsvProducts.header(new CsvTable.Row(1,
            List.of("артикул", "Назва товару", "Категорія*", "Ціна, грн", "Посилання", "Фото", "Невідома колонка")));
        assertThat(header.missing()).isEmpty();
        assertThat(header.positions()).containsEntry(Column.PHOTO_1, 5).doesNotContainKey(Column.DESCRIPTION);

        CsvProducts.Header partial = CsvProducts.header(new CsvTable.Row(1, List.of("Артикул", "Назва")));
        assertThat(partial.missing()).containsExactly(Column.CATEGORY, Column.PRICE, Column.LINK, Column.PHOTO_1);
    }

    @Test
    void templateMarksTheRequiredColumns() {
        assertThat(HEADER).isEqualTo("Артикул*;Назва*;Опис;Категорія*;Ціна (грн)*;Стара ціна (грн);"
            + "Розміри в наявності;Усі розміри;Колір;Посилання*;Фото 1*;Фото 2;Фото 3;Фото 4;Фото 5;Акція до");
    }

    @Test
    void aGoodRowBecomesACard() {
        CsvProducts.Result result = row(2, " A-1 ", "  Сукня   міді ", "Опис\r\nдругий рядок", "сукні", "2 400",
            "2 900", "S, M", "XS, S, M, L", "бежевий, чорний", "instagram.com/brand", PHOTO,
            "https://cdn.example/b.jpg", PHOTO);

        assertThat(result.errors()).isEmpty();
        var card = result.valid();
        assertThat(card.sku()).isEqualTo("A-1");
        assertThat(card.name()).isEqualTo("Сукня міді");
        assertThat(card.description()).isEqualTo("Опис\nдругий рядок");
        assertThat(card.category()).isEqualTo(ProductCategory.DRESSES);
        assertThat(card.priceUah()).isEqualTo(2400);
        assertThat(card.oldPriceUah()).isEqualTo(2900);
        assertThat(card.sizes()).containsExactly(new ProductSize("XS", false), new ProductSize("S", true),
            new ProductSize("M", true), new ProductSize("L", false));
        assertThat(card.colors()).extracting(c -> c.name()).containsExactly("бежевий", "чорний");
        assertThat(card.productUrl()).isEqualTo("https://instagram.com/brand");
        // Фото 3 repeats Фото 1: kept once.
        assertThat(card.photos()).extracting(CsvProducts.Photo::url)
            .containsExactly(PHOTO, "https://cdn.example/b.jpg");
    }

    @Test
    void everyProblemOfARowIsReportedWithItsColumn() {
        CsvProducts.Result result = row(12, "", "", "", "Взуття", "", "", "", "", "", "", "http://cdn.example/a.jpg");

        assertThat(result.valid()).isNull();
        assertThat(result.errors()).containsExactly(
            new RowError(12, "Артикул", Problem.NO_SKU),
            new RowError(12, "Назва", Problem.NO_NAME),
            new RowError(12, "Категорія", Problem.UNKNOWN_CATEGORY),
            new RowError(12, "Ціна (грн)", Problem.NO_PRICE),
            new RowError(12, "Посилання", Problem.NO_LINK),
            new RowError(12, "Фото 1", Problem.PHOTO_NOT_HTTPS));
    }

    @Test
    void limitsAndCrossFieldRules() {
        assertThat(row(3, "x".repeat(101), "n".repeat(101), "d".repeat(5001), "", "1200,50", "1000", "", "", "",
                "@brand", "", "not a url").errors())
            .extracting(RowError::code)
            .containsExactly(Problem.SKU_TOO_LONG, Problem.NAME_TOO_LONG, Problem.DESCRIPTION_TOO_LONG,
                Problem.NO_CATEGORY, Problem.BAD_PRICE, Problem.BAD_LINK, Problem.NO_PHOTO, Problem.PHOTO_NOT_HTTPS);

        assertThat(row(4, "A", "N", "", "Шорти", "1000", "1000", "", "", "", "https://b.example", PHOTO).errors())
            .containsExactly(new RowError(4, "Стара ціна (грн)", Problem.OLD_PRICE_NOT_HIGHER));
        assertThat(row(5, "A", "N", "", "Шорти", "1000", "дорого", "", "", "", "https://b.example", PHOTO).errors())
            .containsExactly(new RowError(5, "Стара ціна (грн)", Problem.BAD_OLD_PRICE));
    }

    @Test
    void sizesWithoutAllSizesAreAllAvailable() {
        assertThat(CsvProducts.sizes("S; M/ L, s", null)).containsExactly(
            new ProductSize("S", true), new ProductSize("M", true), new ProductSize("L", true));
        assertThat(CsvProducts.sizes("XL", "S, M")).containsExactly(
            new ProductSize("S", false), new ProductSize("M", false), new ProductSize("XL", true));
        assertThat(CsvProducts.sizes(" ", "")).isEmpty();
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
        "https://brand.ua/p/1|https://brand.ua/p/1",
        "http://brand.ua|http://brand.ua",
        "t.me/brand_shop|https://t.me/brand_shop",
        "www.instagram.com/brand?igsh=1|https://www.instagram.com/brand?igsh=1",
        "@brand|@brand"})
    void productLinksWithoutSchemeGetHttps(String raw, String expected) {
        assertThat(CsvProducts.productLink(raw)).isEqualTo(expected);
    }

    @Test
    void categoriesByNameKeyOrWithoutTheBrackets() {
        assertThat(CsvCategories.find("Верхній одяг (пальта, куртки)")).contains(ProductCategory.OUTERWEAR);
        assertThat(CsvCategories.find("верхній одяг")).contains(ProductCategory.OUTERWEAR);
        assertThat(CsvCategories.find("СВЕТРИ, ХУДІ Й СВІТШОТИ")).contains(ProductCategory.KNITWEAR);
        assertThat(CsvCategories.find("Сорочки і блузи")).contains(ProductCategory.SHIRTS);
        assertThat(CsvCategories.find("dresses")).contains(ProductCategory.DRESSES);
        assertThat(CsvCategories.find("Взуття")).isEmpty();
        assertThat(CsvCategories.find(null)).isEmpty();
    }
}
