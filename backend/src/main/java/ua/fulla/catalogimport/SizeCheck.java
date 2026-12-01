package ua.fulla.catalogimport;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import ua.fulla.products.ProductSize;

/**
 * The dev size check (ADR-0014, {@code npm run size-check}): how a brand's product page shows
 * its sizes, and how that differs from the sizes stored on our card. No network here; the
 * polite fetching is in {@link SizeCheckConfig}.
 */
final class SizeCheck {

    /** «Немає в наявності», «Нема», «Відсутній», «Закінчився», «Sold out»: can't be ordered. */
    private static final Pattern NOT_IN_STOCK_TEXT = Pattern.compile(
        "(?iu)немає|нема\\b|відсутн|закінчи|розпродан|out of stock|sold out");

    private SizeCheck() {}

    /**
     * Всі. Свої product page: {@code <label class="js-size-value" data-availability="В наявності">
     * <input name="size"><div class="size">32</div></label>}; «Залишилось 3 шт» is in stock too.
     * Null when the page has no size block.
     */
    static List<ProductSize> vsiSvoiPageSizes(Document doc) {
        List<Element> labels = doc.select("label.js-size-value");
        if (labels.isEmpty()) {
            return null;
        }
        Map<String, Boolean> sizes = new LinkedHashMap<>();
        for (Element label : labels) {
            Element text = label.selectFirst(".size");
            String size = ImportText.clean(text == null ? label.text() : text.text());
            if (size == null) {
                continue;
            }
            Element input = label.selectFirst("input");
            String availability = label.attr("data-availability");
            boolean available = (input == null || !input.hasAttr("disabled")) && !label.hasClass("disabled")
                && !NOT_IN_STOCK_TEXT.matcher(availability).find();
            sizes.merge(size, available, Boolean::logicalOr);
        }
        return toSizes(sizes);
    }

    /**
     * Shopify's {@code /products/<handle>.js}: {@code variants[]} with {@code available} and
     * {@code option1…3}; {@code options} are names or {@code {name, position}} objects. Null when
     * the text is not such a file or the product has no size option.
     */
    static List<ProductSize> shopifyProductJsSizes(String json) {
        JsonNode product;
        try {
            product = JsonLdProducts.LENIENT_JSON.readTree(json);
        } catch (JacksonException e) {
            return null;
        }
        if (product == null || !product.isObject() || !product.path("variants").isArray()) {
            return null;
        }
        int position = 0;
        JsonNode options = product.path("options");
        for (int i = 0; i < options.size(); i++) {
            JsonNode option = options.get(i);
            String name = option.isObject() ? JsonLdProducts.text(option.get("name")) : JsonLdProducts.text(option);
            if (name != null && Pattern.compile("(?iu)size|розмір|размер").matcher(name).find()) {
                JsonNode pos = option.get("position");
                position = pos != null && pos.isNumber() ? pos.asInt() : i + 1;
                break;
            }
        }
        if (position == 0) {
            return null;
        }
        Map<String, Boolean> sizes = new LinkedHashMap<>();
        for (JsonNode variant : product.path("variants")) {
            String label = ImportText.clean(JsonLdProducts.text(variant.get("option" + position)));
            if (label != null) {
                JsonNode available = variant.get("available");
                sizes.merge(label, available == null || available.isNull() || available.asBoolean(), Boolean::logicalOr);
            }
        }
        return toSizes(sizes);
    }

    /**
     * The differences of one card, in Ukrainian, for the report: sizes only on the site, sizes
     * only on our card, and sizes whose stock differs. Labels are compared without case and extra
     * spaces (XS = xs). Empty when they match.
     */
    static List<String> differences(List<ProductSize> ours, List<ProductSize> site) {
        Map<String, ProductSize> ourByKey = byKey(ours);
        Map<String, ProductSize> siteByKey = byKey(site);
        List<String> result = new ArrayList<>();
        List<String> missing = siteByKey.keySet().stream().filter(k -> !ourByKey.containsKey(k))
            .map(k -> siteByKey.get(k).label() + (siteByKey.get(k).available() ? "" : " (на сайті недоступний)"))
            .toList();
        if (!missing.isEmpty()) {
            result.add("немає в нас: " + String.join(", ", missing));
        }
        List<String> extra = ourByKey.keySet().stream().filter(k -> !siteByKey.containsKey(k))
            .map(k -> ourByKey.get(k).label()).toList();
        if (!extra.isEmpty()) {
            result.add("немає на сайті: " + String.join(", ", extra));
        }
        for (Map.Entry<String, ProductSize> entry : ourByKey.entrySet()) {
            ProductSize other = siteByKey.get(entry.getKey());
            if (other != null && other.available() != entry.getValue().available()) {
                result.add(entry.getValue().label() + ": у нас " + stock(entry.getValue().available())
                    + ", на сайті " + stock(other.available()));
            }
        }
        return result;
    }

    /** «26 ✓, 28 ✓, 32 ✗» (✗ = not in stock); «—» for no sizes. */
    static String format(List<ProductSize> sizes) {
        if (sizes == null) {
            return "не прочитано";
        }
        if (sizes.isEmpty()) {
            return "—";
        }
        return sizes.stream().map(s -> s.label() + (s.available() ? " ✓" : " ✗")).collect(Collectors.joining(", "));
    }

    private static String stock(boolean available) {
        return available ? "є" : "немає";
    }

    private static Map<String, ProductSize> byKey(List<ProductSize> sizes) {
        Map<String, ProductSize> result = new LinkedHashMap<>();
        for (ProductSize size : sizes) {
            String key = size.label().strip().replaceAll("\\s+", " ").toUpperCase(Locale.ROOT);
            result.merge(key, size, (a, b) -> a.available() ? a : b);
        }
        return result;
    }

    private static List<ProductSize> toSizes(Map<String, Boolean> sizes) {
        List<ProductSize> result = new ArrayList<>();
        sizes.forEach((label, available) -> result.add(new ProductSize(label, available)));
        return result;
    }
}
