package ua.fulla.catalogimport;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import ua.fulla.common.HttpUrlValidator;
import ua.fulla.common.HttpsUrlValidator;
import ua.fulla.products.ProductCategory;
import ua.fulla.products.ProductColor;
import ua.fulla.products.ProductSize;
import ua.fulla.products.Sale;

/**
 * The columns of the brand's CSV template and the rules of one row (ADR-0017, addendum
 * 2026-12-02 (3)). One row = one product. Required columns are marked {@code *} in the
 * template; a header is recognised without the star, the part in brackets, case, spaces and
 * punctuation («Ціна (грн)*» = «ціна»). Every problem of a row is reported, with the row number
 * and the column; the row is then skipped.
 */
final class CsvProducts {

    static final int SKU_MAX = 100;
    static final int NAME_MAX = 100;
    static final int DESCRIPTION_MAX = 5000;
    static final int URL_MAX = 2048;
    static final int PRICE_MAX = 1_000_000;
    static final int SIZES_MAX = 50;
    static final int SIZE_LABEL_MAX = 30;

    /** The template's columns, in its order; the title is what the template and the report show. */
    enum Column {
        SKU("Артикул", true, "sku", "код", "кодтовару"),
        NAME("Назва", true, "назватовару", "name"),
        DESCRIPTION("Опис", false, "description"),
        CATEGORY("Категорія", true, "category"),
        PRICE("Ціна (грн)", true, "price"),
        OLD_PRICE("Стара ціна (грн)", false, "oldprice"),
        SIZES_IN_STOCK("Розміри в наявності", false, "розміривнаявності", "розміри"),
        ALL_SIZES("Усі розміри", false, "всірозміри"),
        COLOR("Колір", false, "кольори", "color"),
        LINK("Посилання", true, "посиланнянатовар", "link", "url"),
        PHOTO_1("Фото 1", true, "фото", "photo1"),
        PHOTO_2("Фото 2", false, "photo2"),
        PHOTO_3("Фото 3", false, "photo3"),
        PHOTO_4("Фото 4", false, "photo4"),
        PHOTO_5("Фото 5", false, "photo5"),
        /** The sale's last day: 2026-12-15 or 15.12.2026; needs «Стара ціна». Last, so old files still fit. */
        SALE_ENDS_AT("Акція до", false, "saleendsat", "saleends");

        final String title;
        final boolean required;
        private final List<String> aliases;

        Column(String title, boolean required, String... aliases) {
            this.title = title;
            this.required = required;
            this.aliases = List.of(aliases);
        }

        /** «Назва*» for a required column: how the template's header row marks it. */
        String templateTitle() {
            return required ? title + "*" : title;
        }

        static final List<Column> PHOTOS = List.of(PHOTO_1, PHOTO_2, PHOTO_3, PHOTO_4, PHOTO_5);
    }

    /** Why a row (or the header, row 1) was not imported; the frontend has a Ukrainian text for each. */
    enum Problem {
        MISSING_COLUMN,
        NO_SKU,
        SKU_TOO_LONG,
        DUPLICATE_SKU,
        NO_NAME,
        NAME_TOO_LONG,
        NO_CATEGORY,
        UNKNOWN_CATEGORY,
        NO_PRICE,
        BAD_PRICE,
        BAD_OLD_PRICE,
        OLD_PRICE_NOT_HIGHER,
        /** «Акція до» is not a date, or there is no «Стара ціна». */
        BAD_SALE_END,
        NO_LINK,
        BAD_LINK,
        NO_PHOTO,
        PHOTO_NOT_HTTPS,
        PHOTO_NOT_IMAGE,
        DESCRIPTION_TOO_LONG,
        /** The database did not take the row (e.g. the same «Артикул» uploaded twice at once). */
        NOT_SAVED
    }

    /** One problem: the row number (1 = the header), the column's title (null: the whole row). */
    record RowError(int row, String column, Problem code) {

        static RowError of(int row, Column column, Problem code) {
            return new RowError(row, column == null ? null : column.title, code);
        }
    }

    /** A row that passed every rule that needs no network; its photos are checked afterwards. */
    record ValidRow(
            int row,
            String sku,
            String name,
            int priceUah,
            Integer oldPriceUah,
            /** The end of the sale (the day after «Акція до», Kyiv); null when none. */
            Instant saleEndsAt,
            /** Фото 1 first, then the others without repeats; each with its column. */
            List<Photo> photos,
            String productUrl,
            List<ProductSize> sizes,
            List<ProductColor> colors,
            String description,
            ProductCategory category) {

        ValidRow {
            photos = List.copyOf(photos);
            sizes = List.copyOf(sizes);
            colors = List.copyOf(colors);
        }
    }

    /** A photo URL of a row and its column («Фото 2»). */
    record Photo(Column column, String url) {}

    /** Where each known column is in the file (by index); unknown columns are ignored. */
    record Header(Map<Column, Integer> positions) {

        Header {
            positions = Map.copyOf(positions);
        }

        /** Required columns the header lacks, in template order. */
        List<Column> missing() {
            return java.util.Arrays.stream(Column.values())
                .filter(column -> column.required && !positions.containsKey(column))
                .toList();
        }

        String value(CsvTable.Row row, Column column) {
            Integer index = positions.get(column);
            if (index == null || index >= row.fields().size()) {
                return "";
            }
            return row.fields().get(index);
        }
    }

    private static final Pattern BRACKETS = Pattern.compile("\\([^)]*\\)");
    private static final Pattern CURRENCY_WORD = Pattern.compile("(?U)\\b(?:грн|uah)\\b|₴");
    private static final Pattern NOT_LETTER_OR_DIGIT = Pattern.compile("[^\\p{L}\\p{N}]+");
    private static final Pattern SPACES = Pattern.compile("[\\s\\u00A0\\u202F\\u2007]+");
    /** Control characters other than line breaks and tabs (Postgres can't even store U+0000). */
    private static final Pattern CONTROL = Pattern.compile("[\\p{Cc}&&[^\\n\\t]]");
    /** "1 200", "1200,00", "1.200", "1 200.5": digits in groups of three, then 1–2 decimals. */
    private static final Pattern PRICE = Pattern.compile("(\\d{1,3}(?:[.,]\\d{3})+|\\d+)(?:[.,](\\d{1,2}))?");
    private static final Pattern CURRENCY = Pattern.compile("(?iu)грн\\.?|uah|₴");

    private static final HttpUrlValidator HTTP_URL = new HttpUrlValidator();
    private static final HttpsUrlValidator HTTPS_URL = new HttpsUrlValidator();

    private CsvProducts() {}

    /**
     * «Ціна (грн)*», «Ціна, грн» → «ціна»: lower case, no brackets, no currency word, no star,
     * spaces, apostrophes or other punctuation.
     */
    static String headerKey(String title) {
        String text = BRACKETS.matcher(title).replaceAll(" ").toLowerCase(Locale.ROOT);
        text = CURRENCY_WORD.matcher(text).replaceAll(" ");
        return NOT_LETTER_OR_DIGIT.matcher(text).replaceAll("");
    }

    static Header header(CsvTable.Row row) {
        Map<String, Column> byKey = new LinkedHashMap<>();
        for (Column column : Column.values()) {
            byKey.put(headerKey(column.title), column);
            column.aliases.forEach(alias -> byKey.putIfAbsent(alias, column));
        }
        Map<Column, Integer> positions = new EnumMap<>(Column.class);
        for (int i = 0; i < row.fields().size(); i++) {
            Column column = byKey.get(headerKey(row.fields().get(i)));
            if (column != null) {
                positions.putIfAbsent(column, i);
            }
        }
        return new Header(positions);
    }

    /** Checks one product row: the valid values, or every problem of the row. */
    static Result row(Header header, CsvTable.Row row) {
        List<RowError> errors = new ArrayList<>();
        int number = row.number();

        String sku = oneLine(header.value(row, Column.SKU));
        if (sku == null) {
            errors.add(RowError.of(number, Column.SKU, Problem.NO_SKU));
        } else if (sku.codePointCount(0, sku.length()) > SKU_MAX) {
            errors.add(RowError.of(number, Column.SKU, Problem.SKU_TOO_LONG));
        }

        String name = oneLine(header.value(row, Column.NAME));
        if (name == null) {
            errors.add(RowError.of(number, Column.NAME, Problem.NO_NAME));
        } else if (name.codePointCount(0, name.length()) > NAME_MAX) {
            errors.add(RowError.of(number, Column.NAME, Problem.NAME_TOO_LONG));
        }

        String description = text(header.value(row, Column.DESCRIPTION));
        if (description != null && description.codePointCount(0, description.length()) > DESCRIPTION_MAX) {
            errors.add(RowError.of(number, Column.DESCRIPTION, Problem.DESCRIPTION_TOO_LONG));
        }

        String categoryText = oneLine(header.value(row, Column.CATEGORY));
        Optional<ProductCategory> category = CsvCategories.find(categoryText);
        if (categoryText == null) {
            errors.add(RowError.of(number, Column.CATEGORY, Problem.NO_CATEGORY));
        } else if (category.isEmpty()) {
            errors.add(RowError.of(number, Column.CATEGORY, Problem.UNKNOWN_CATEGORY));
        }

        String priceText = oneLine(header.value(row, Column.PRICE));
        Integer price = priceUah(priceText);
        if (priceText == null) {
            errors.add(RowError.of(number, Column.PRICE, Problem.NO_PRICE));
        } else if (price == null) {
            errors.add(RowError.of(number, Column.PRICE, Problem.BAD_PRICE));
        }

        String oldPriceText = oneLine(header.value(row, Column.OLD_PRICE));
        Integer oldPrice = priceUah(oldPriceText);
        if (oldPriceText != null && oldPrice == null) {
            errors.add(RowError.of(number, Column.OLD_PRICE, Problem.BAD_OLD_PRICE));
        } else if (oldPrice != null && price != null && oldPrice <= price) {
            errors.add(RowError.of(number, Column.OLD_PRICE, Problem.OLD_PRICE_NOT_HIGHER));
        }
        String saleEndText = oneLine(header.value(row, Column.SALE_ENDS_AT));
        LocalDate saleLastDay = Sale.parseDay(saleEndText);
        if (saleEndText != null && (saleLastDay == null || oldPriceText == null)) {
            errors.add(RowError.of(number, Column.SALE_ENDS_AT, Problem.BAD_SALE_END));
        }

        String link = productLink(oneLine(header.value(row, Column.LINK)));
        if (link == null) {
            errors.add(RowError.of(number, Column.LINK, Problem.NO_LINK));
        } else if (link.length() > URL_MAX || !HTTP_URL.isValid(link, null)) {
            errors.add(RowError.of(number, Column.LINK, Problem.BAD_LINK));
        }

        List<Photo> photos = new ArrayList<>();
        for (Column column : Column.PHOTOS) {
            String photo = oneLine(header.value(row, column));
            if (photo == null) {
                if (column == Column.PHOTO_1) {
                    errors.add(RowError.of(number, column, Problem.NO_PHOTO));
                }
                continue;
            }
            if (photo.length() > URL_MAX || !HTTPS_URL.isValid(photo, null)) {
                errors.add(RowError.of(number, column, Problem.PHOTO_NOT_HTTPS));
            } else if (photos.stream().noneMatch(known -> known.url().equals(photo))) {
                photos.add(new Photo(column, photo));
            }
        }

        if (!errors.isEmpty()) {
            return new Result(null, errors, sku);
        }
        List<ProductSize> sizes = sizes(header.value(row, Column.SIZES_IN_STOCK), header.value(row, Column.ALL_SIZES));
        List<ProductColor> colors = ImportText.colors(oneLine(header.value(row, Column.COLOR)));
        return new Result(
            new ValidRow(number, sku, name, price, oldPrice,
                saleLastDay == null ? null : Sale.endOf(saleLastDay), photos, link, sizes, colors, description, category.get()),
            List.of(), sku);
    }

    /** A checked row: {@code valid} or its {@code errors}; {@code sku} as read (null if empty). */
    record Result(ValidRow valid, List<RowError> errors, String sku) {

        Result {
            errors = List.copyOf(errors);
        }
    }

    /**
     * A price in whole hryvnias: «1200», «1 200», «1200,00», «1.200», «1200 грн». Kopecks other
     * than zero, zero, negative numbers and anything above 1 000 000 are refused (null).
     */
    static Integer priceUah(String raw) {
        if (raw == null) {
            return null;
        }
        String text = SPACES.matcher(CURRENCY.matcher(raw).replaceAll("")).replaceAll("").strip();
        Matcher matcher = PRICE.matcher(text);
        if (!matcher.matches()) {
            return null;
        }
        String kopecks = matcher.group(2);
        if (kopecks != null && Integer.parseInt(kopecks) != 0) {
            return null;
        }
        BigDecimal value = new BigDecimal(matcher.group(1).replace(".", "").replace(",", ""));
        if (value.signum() <= 0 || value.compareTo(BigDecimal.valueOf(PRICE_MAX)) > 0) {
            return null;
        }
        return value.intValueExact();
    }

    /**
     * The product link: the brand's product page, Instagram or Telegram. «instagram.com/brand» or
     * «t.me/brand» without a scheme gets {@code https://}; null for empty.
     */
    static String productLink(String raw) {
        if (raw == null) {
            return null;
        }
        if (!raw.contains("://") && raw.indexOf(' ') < 0 && raw.matches("(?i)[\\p{L}\\p{N}.-]+\\.[\\p{L}]{2,}(?:[/?#].*)?")) {
            return "https://" + raw;
        }
        return raw;
    }

    /**
     * Sizes «S, M, L» (also separated by «;» or «/»): every size of «Усі розміри» in its order,
     * available when «Розміри в наявності» has it; sizes in stock that «Усі розміри» lacks are
     * added after them. Without «Усі розміри» every size in stock is listed as available.
     */
    static List<ProductSize> sizes(String inStock, String all) {
        List<String> available = labels(inStock);
        List<String> listed = labels(all);
        List<ProductSize> sizes = new ArrayList<>();
        for (String label : listed) {
            sizes.add(new ProductSize(label, containsIgnoreCase(available, label)));
        }
        for (String label : available) {
            if (!containsIgnoreCase(listed, label)) {
                sizes.add(new ProductSize(label, true));
            }
        }
        return sizes.size() > SIZES_MAX ? sizes.subList(0, SIZES_MAX) : sizes;
    }

    private static List<String> labels(String text) {
        List<String> labels = new ArrayList<>();
        if (text == null) {
            return labels;
        }
        for (String part : text.split("[,;/]")) {
            String label = oneLine(part);
            if (label != null && label.length() <= SIZE_LABEL_MAX && !containsIgnoreCase(labels, label)) {
                labels.add(label);
            }
        }
        return labels;
    }

    private static boolean containsIgnoreCase(List<String> labels, String label) {
        return labels.stream().anyMatch(other -> other.equalsIgnoreCase(label));
    }

    /** One line of text: whitespace collapsed, no control characters; null for empty. */
    static String oneLine(String raw) {
        if (raw == null) {
            return null;
        }
        String text = SPACES.matcher(CONTROL.matcher(raw).replaceAll("")).replaceAll(" ").strip();
        return text.isEmpty() ? null : text;
    }

    /** A text that keeps its line breaks (the description); null for empty. */
    static String text(String raw) {
        if (raw == null) {
            return null;
        }
        String text = CONTROL.matcher(raw.replace("\r\n", "\n").replace('\r', '\n')).replaceAll("").strip();
        return text.isEmpty() ? null : text;
    }
}
