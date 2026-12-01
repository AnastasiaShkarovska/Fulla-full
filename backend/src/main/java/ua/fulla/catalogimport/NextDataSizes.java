package ua.fulla.catalogimport;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import ua.fulla.products.ProductSize;

/**
 * Sizes of a Next.js product page whose JSON-LD has none (Gepur): the page's
 * {@code <script id="__NEXT_DATA__">} holds {@code props.pageProps.productPage.data} — a JSON
 * string (or object) with {@code sizes: [{label: "xs", state_status: 1 | 2}, …]}. {@code 1} is in
 * stock and can be ordered, {@code 2} is greyed out on the site (checked on three Gepur pages,
 * 2026-11-30: shorty-37240 shows only L, its data has L = 1 and XS, S, M = 2). Any other status is
 * treated as not in stock. Letter labels are upper-cased (xs → XS, xl-3xl → XL-3XL).
 */
final class NextDataSizes {

    private static final int IN_STOCK = 1;

    private NextDataSizes() {}

    /** The sizes in the page's order, or an empty list when the page has no such data. */
    static List<ProductSize> read(Document doc) {
        Element script = doc.selectFirst("script#__NEXT_DATA__");
        if (script == null) {
            return List.of();
        }
        try {
            JsonNode data = JsonLdProducts.LENIENT_JSON.readTree(script.data())
                .path("props").path("pageProps").path("productPage").path("data");
            if (data.isString()) {
                data = JsonLdProducts.LENIENT_JSON.readTree(data.asString());
            }
            Map<String, Boolean> sizes = new LinkedHashMap<>();
            for (JsonNode size : JsonLdProducts.list(data.get("sizes"))) {
                String label = ImportText.clean(JsonLdProducts.text(size.get("label")));
                if (label == null) {
                    continue;
                }
                if (label.matches("[a-zA-Z0-9/-]{1,12}")) {
                    label = label.toUpperCase(Locale.ROOT);
                }
                JsonNode status = size.get("state_status");
                boolean available = status != null && status.isNumber() && status.asInt() == IN_STOCK;
                sizes.merge(label, available, Boolean::logicalOr);
            }
            return sizes.entrySet().stream().map(e -> new ProductSize(e.getKey(), e.getValue())).toList();
        } catch (JacksonException e) {
            return List.of();
        }
    }
}
