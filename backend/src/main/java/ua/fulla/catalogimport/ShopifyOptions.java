package ua.fulla.catalogimport;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;
import ua.fulla.products.ProductSize;

/**
 * Which option of a Shopify product is the size (and which the colour). A shop may put the size
 * in any of {@code option1…3}: Gunia Project has «Колір» first and «Розмір» second, so a reading
 * of only the first option took «Brown» for nothing and left the card without sizes. Found by the
 * option's name (any case: «Size», «Розмір », «Размер», «Sizes», «Size / Розмір»); a shop that
 * names the option otherwise («Title», «Варіант») by its values, when all of them look like
 * sizes. A colour option is never the size.
 */
final class ShopifyOptions {

    private static final Pattern SIZE_NAME = Pattern.compile("(?iu)\\bsizes?\\b|розмір|размер");
    private static final Pattern COLOR_NAME = Pattern.compile("(?iu)colou?r|колір|цвет|колiр");

    /** One letter size: XXS, XS, S, M, L, XL, XXL, XXXL, 2XL…6XL (any case). */
    private static final String LETTER = "(?:x{0,3}s|m|x{0,4}l|[2-6]xl)";
    /** One number size 34–56 (a European clothing size). */
    private static final String NUMBER = "(?:3[4-9]|4\\d|5[0-6])";
    /** A size, or two of them «XS/S», «XS-S», «42/44», «42-44»; or one size for all. */
    private static final Pattern SIZE_VALUE = Pattern.compile(
        "(?iu)(?:" + LETTER + "(?:\\s*[/-]\\s*" + LETTER + ")?"
            + "|" + NUMBER + "(?:\\s*[/-]\\s*" + NUMBER + ")?"
            + "|one\\s*size|os|onesize|універсальний|єдиний розмір)");

    private ShopifyOptions() {}

    /** «Size», «розмір», «SIZES», «Size / Розмір»: an option that holds the size. */
    static boolean isSizeName(String name) {
        return name != null && SIZE_NAME.matcher(name).find() && !COLOR_NAME.matcher(name).find();
    }

    static boolean isColorName(String name) {
        return name != null && COLOR_NAME.matcher(name).find();
    }

    /** XXS–XXXL, 2XL, XS/S, 34–56, 42-44, ONE SIZE, OS: a value that is a clothing size. */
    static boolean looksLikeSize(String value) {
        String text = ImportText.clean(value);
        return text != null && SIZE_VALUE.matcher(text).matches();
    }

    /**
     * The 1-based position (as in {@code option1…3}) of the product's size option, or 0. By name
     * first; else the first option that is not a colour and whose every value looks like a size.
     * {@code options} are Shopify's {@code options[]}: objects {@code {name, position, values}}
     * ({@code products.json}) or plain names ({@code /products/<handle>.js} may give either).
     */
    static int sizePosition(JsonNode product) {
        List<JsonNode> options = options(product);
        for (int i = 0; i < options.size(); i++) {
            if (isSizeName(name(options.get(i)))) {
                return position(options.get(i), i);
            }
        }
        for (int i = 0; i < options.size(); i++) {
            if (isColorName(name(options.get(i)))) {
                continue;
            }
            List<String> values = values(product, options.get(i), position(options.get(i), i));
            if (!values.isEmpty() && values.stream().allMatch(ShopifyOptions::looksLikeSize)) {
                return position(options.get(i), i);
            }
        }
        return 0;
    }

    /** The 1-based position of the colour option, or 0. */
    static int colorPosition(JsonNode product) {
        List<JsonNode> options = options(product);
        for (int i = 0; i < options.size(); i++) {
            if (isColorName(name(options.get(i)))) {
                return position(options.get(i), i);
            }
        }
        return 0;
    }

    /**
     * The sizes of a Shopify product, in the variants' order, each in stock when any of its
     * variants is ({@code variants[].available}; missing = in stock). Empty without a size option.
     */
    static List<ProductSize> sizes(JsonNode product) {
        int position = sizePosition(product);
        if (position == 0) {
            return List.of();
        }
        Map<String, Boolean> sizes = new LinkedHashMap<>();
        for (JsonNode variant : JsonLdProducts.list(product.get("variants"))) {
            String label = ImportText.clean(JsonLdProducts.text(variant.get("option" + position)));
            if (label != null) {
                sizes.merge(label, isAvailable(variant), Boolean::logicalOr);
            }
        }
        List<ProductSize> list = new ArrayList<>();
        sizes.forEach((label, available) -> list.add(new ProductSize(label, available)));
        return list;
    }

    /**
     * The size in a variant's name on a Shopify page's JSON-LD («Riabchyk Cardigan - Brown / XS»:
     * the options after « - », split by « / »): the one part that looks like a size, or null
     * (none, or more than one).
     */
    static String sizeInVariantName(String variantName) {
        String text = ImportText.clean(variantName);
        if (text == null) {
            return null;
        }
        int dash = text.lastIndexOf(" - ");
        String options = dash < 0 ? text : text.substring(dash + 3);
        String found = null;
        for (String part : options.split("\\s+/\\s+")) {
            if (looksLikeSize(part)) {
                if (found != null) {
                    return null;
                }
                found = ImportText.clean(part);
            }
        }
        return found;
    }

    static boolean isAvailable(JsonNode variant) {
        JsonNode available = variant.get("available");
        return available == null || available.isNull() || available.asBoolean();
    }

    /** Every entry of {@code options[]}: objects and plain names alike. */
    private static List<JsonNode> options(JsonNode product) {
        List<JsonNode> options = new ArrayList<>();
        JsonNode node = product.get("options");
        if (node != null && node.isArray()) {
            node.forEach(options::add);
        }
        return options;
    }

    private static String name(JsonNode option) {
        return ImportText.clean(option.isObject() ? JsonLdProducts.text(option.get("name")) : JsonLdProducts.text(option));
    }

    private static int position(JsonNode option, int index) {
        JsonNode position = option.isObject() ? option.get("position") : null;
        return position != null && position.isNumber() ? position.asInt() : index + 1;
    }

    /** The option's {@code values}, else the variants' {@code option<position>}. */
    private static List<String> values(JsonNode product, JsonNode option, int position) {
        List<String> values = new ArrayList<>();
        if (option.isObject() && option.get("values") != null && option.get("values").isArray()) {
            for (JsonNode value : option.get("values")) {
                String text = ImportText.clean(JsonLdProducts.text(value));
                if (text != null) {
                    values.add(text);
                }
            }
            return values;
        }
        for (JsonNode variant : JsonLdProducts.list(product.get("variants"))) {
            String text = ImportText.clean(JsonLdProducts.text(variant.get("option" + position)));
            if (text != null && !values.contains(text)) {
                values.add(text);
            }
        }
        return values;
    }
}
