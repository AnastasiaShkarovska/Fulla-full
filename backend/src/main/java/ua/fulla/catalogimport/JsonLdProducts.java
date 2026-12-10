package ua.fulla.catalogimport;

import java.net.URI;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import tools.jackson.core.JacksonException;
import tools.jackson.core.json.JsonReadFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import ua.fulla.products.ProductColor;
import ua.fulla.products.ProductSize;

/**
 * Schema.org {@code Product} / {@code ProductGroup} in a page's JSON-LD. The helpers are shared
 * by the demo importer (ADR-0014, which adds site-specific HTML sizes) and the generic brand
 * site importer (ADR-0017, {@link #parse}: JSON-LD, plus the sizes of a Next.js page's data when
 * the JSON-LD has none, {@link NextDataSizes}).
 */
final class JsonLdProducts {

    /** Some pages put raw line breaks inside JSON strings (Cher'17 descriptions); browsers accept that. */
    static final JsonMapper LENIENT_JSON = JsonMapper.builder()
        .enable(JsonReadFeature.ALLOW_UNESCAPED_CONTROL_CHARS)
        .enable(JsonReadFeature.ALLOW_TRAILING_COMMA)
        .build();

    private static final Set<String> PRODUCT_TYPES = Set.of("Product", "ProductGroup");

    private JsonLdProducts() {}

    /**
     * The generic reading of one product page (ADR-0017): name, photo, price (UAH only), sizes of
     * a {@code ProductGroup}'s {@code hasVariant}, availability, colour, material, description.
     * Empty when the page has no usable product (no JSON-LD product, no name, price or https
     * photo, another currency) or it is not clothing.
     */
    static Optional<ImportedItem> parse(String html, String pageUrl, String brandName, String externalId) {
        return parse(Jsoup.parse(html, pageUrl), pageUrl, brandName, externalId);
    }

    /** {@link #parse(String, String, String, String)} of a page that is already parsed. */
    static Optional<ImportedItem> parse(Document doc, String pageUrl, String brandName, String externalId) {
        JsonNode product = findProduct(doc);
        if (product == null || externalId == null) {
            return Optional.empty();
        }
        String name = ImportText.cardName(text(product.get("name")));
        if (!ClothingFilter.isClothing(name, ImportText.clean(text(product.get("category"))), null)) {
            return Optional.empty();
        }
        List<JsonNode> variants = list(product.get("hasVariant"));
        List<JsonNode> offers = new ArrayList<>(list(product.get("offers")));
        for (JsonNode variant : variants) {
            offers.addAll(list(variant.get("offers")));
        }
        JsonNode offer = offers.isEmpty() ? null : offers.get(0);
        String currency = offer == null ? null : ImportText.clean(text(offer.get("priceCurrency")));
        if (currency != null && !currency.equalsIgnoreCase("UAH")) {
            return Optional.empty();
        }
        Integer price = offer == null ? null
            : ImportText.priceUah(firstNonBlank(text(offer.get("price")), text(offer.get("lowPrice"))));
        String photoUrl = imageUrl(product.get("image"));
        if (photoUrl == null && !variants.isEmpty()) {
            photoUrl = imageUrl(variants.get(0).get("image"));
        }
        if (name == null || price == null || !ImportText.isHttps(photoUrl)) {
            return Optional.empty();
        }

        Map<String, Boolean> sizeMap = new LinkedHashMap<>();
        for (JsonNode variant : variants) {
            JsonNode sizeNode = variant.get("size");
            String size = ImportText.clean(sizeNode != null && sizeNode.isObject() ? text(sizeNode.get("name")) : text(sizeNode));
            if (size == null) {
                // A Shopify page names its variants «Riabchyk Cardigan - Brown / XS», no `size`:
                // the part that looks like a size, never the colour.
                size = ShopifyOptions.sizeInVariantName(text(variant.get("name")));
            }
            if (size != null) {
                JsonNode variantOffer = first(variant.get("offers"));
                boolean available = variantOffer == null || isAvailable(text(variantOffer.get("availability")));
                sizeMap.merge(size, available, Boolean::logicalOr);
            }
        }
        List<ProductSize> sizes = new ArrayList<>();
        sizeMap.forEach((label, available) -> sizes.add(new ProductSize(label, available)));
        if (sizes.isEmpty()) {
            // No variants in the JSON-LD (one Offer for the whole product): the page's own data
            // may still list the sizes with their stock (Gepur, Next.js).
            sizes.addAll(NextDataSizes.read(doc));
        }
        boolean offerAvailable = offers.isEmpty()
            || offers.stream().anyMatch(o -> isAvailable(text(o.get("availability"))));
        if (sizes.isEmpty()) {
            // A WooCommerce product without variations (Mamakazala) only names its sizes in the
            // «Розмір» attribute: each one has the product's own stock.
            for (String label : wooSizeAttribute(doc)) {
                sizes.add(new ProductSize(label, offerAvailable));
            }
        }

        // The one Offer says «InStock» when any size is: with sizes, in stock = some size is.
        boolean available = offerAvailable && (sizes.isEmpty() || sizes.stream().anyMatch(ProductSize::available));
        Map<String, String> properties = additionalProperties(product.get("additionalProperty"));
        String color = firstNonBlank(text(product.get("color")), properties.get("колір"));
        String material = firstNonBlank(text(product.get("material")), properties.get("матеріал"));
        List<ProductColor> colors = ImportText.colors(color);
        // Colour switching: a ProductGroup's variants with their own colour, image and link.
        ColorVariants colorVariants = new ColorVariants();
        for (JsonNode variant : variants) {
            JsonNode variantOffer = first(variant.get("offers"));
            JsonNode sizeNode = variant.get("size");
            String size = ImportText.clean(sizeNode != null && sizeNode.isObject() ? text(sizeNode.get("name")) : text(sizeNode));
            String variantUrl = firstNonBlank(variantOffer == null ? null : text(variantOffer.get("url")),
                text(variant.get("url")));
            Integer variantPrice = variantOffer == null ? null
                : ImportText.priceUah(firstNonBlank(text(variantOffer.get("price")), text(variantOffer.get("lowPrice"))));
            // The product's name: a variant's own one often carries the size («… - Brown / XS»).
            colorVariants.add(text(variant.get("color")), name,
                variantPrice == null ? price : variantPrice, imageUrl(variant.get("image")), resolve(pageUrl, variantUrl),
                variantOffer == null || isAvailable(text(variantOffer.get("availability"))), size, null);
        }
        return Optional.of(new ImportedItem(
            externalId,
            brandName,
            name,
            price,
            photoUrl,
            pageUrl,
            available,
            sizes,
            colors,
            ImportText.limit(material, ImportText.MATERIAL_MAX),
            ImportText.plainText(text(product.get("description")), ImportText.DESCRIPTION_MAX),
            ImportedItem.categories(ImportText.clean(text(product.get("category")))))
            .withColorVariants(colorVariants.build()));
    }

    // ---------- shared helpers ----------

    /**
     * The sizes of WooCommerce's attribute table ({@code <tr class="…--attribute_pa_size">
     * <td><p>L, M, S, XL</p></td>}), in the page's order, each once; empty without one.
     */
    static List<String> wooSizeAttribute(Document doc) {
        Element cell = doc.selectFirst("tr[class*=attribute_pa_size] td, tr[class*=attribute_pa_rozmir] td");
        if (cell == null) {
            return List.of();
        }
        Set<String> labels = new LinkedHashSet<>();
        for (String part : cell.text().split("[,;|]")) {
            String label = ImportText.clean(part);
            if (label != null && label.length() <= 20) {
                labels.add(label);
            }
        }
        return List.copyOf(labels);
    }

    /**
     * The page's canonical URL when it is an {@code https} URL of the page's own host, else the
     * page URL itself (a missing, empty or foreign canonical link is ignored).
     */
    static String canonicalUrl(Document doc, String pageUrl) {
        Element link = doc.selectFirst("link[rel=canonical][href]");
        String href = link == null || link.attr("href").isBlank() ? null : link.absUrl("href");
        URI canonical = ImportText.parse(href);
        URI page = ImportText.parse(pageUrl);
        if (canonical != null && page != null && "https".equalsIgnoreCase(canonical.getScheme())
                && canonical.getHost() != null && canonical.getHost().equalsIgnoreCase(page.getHost())) {
            return href;
        }
        return pageUrl;
    }

    /** {@code sku} of a JSON-LD product, or null. */
    static String sku(JsonNode product) {
        return product == null ? null : ImportText.clean(text(product.get("sku")));
    }

    /**
     * The JSON-LD {@code Product} that describes this page: its {@code url}, {@code @id} or offer
     * {@code url} is the page or its canonical URL (compared by host and path, without a trailing
     * slash, query or fragment). Null when no product names this page, e.g. when the JSON-LD lists
     * only similar products (Andre Tan): the caller then reads the page's main product block.
     */
    static JsonNode findProductFor(Document doc, String pageUrl) {
        Set<String> pageKeys = new HashSet<>();
        pageKeys.add(urlKey(pageUrl));
        pageKeys.add(urlKey(canonicalUrl(doc, pageUrl)));
        pageKeys.remove(null);
        for (Element script : doc.select("script[type=application/ld+json]")) {
            JsonNode root;
            try {
                root = LENIENT_JSON.readTree(script.data());
            } catch (JacksonException e) {
                continue;
            }
            List<JsonNode> products = new ArrayList<>();
            collectProducts(root, products);
            for (JsonNode product : products) {
                List<String> urls = new ArrayList<>();
                urls.add(text(product.get("url")));
                urls.add(text(product.get("@id")));
                for (JsonNode offer : list(product.get("offers"))) {
                    urls.add(text(offer.get("url")));
                }
                if (urls.stream().map(JsonLdProducts::urlKey).anyMatch(pageKeys::contains)) {
                    return product;
                }
            }
        }
        return null;
    }

    /** Lower-case host + path without trailing slashes; null when not an absolute URL. */
    private static String urlKey(String url) {
        URI uri = ImportText.parse(url == null ? null : url.strip());
        if (uri == null || uri.getHost() == null) {
            return null;
        }
        String path = uri.getRawPath() == null ? "" : uri.getRawPath();
        while (path.endsWith("/")) {
            path = path.substring(0, path.length() - 1);
        }
        return uri.getHost().toLowerCase(Locale.ROOT) + path;
    }

    private static void collectProducts(JsonNode node, List<JsonNode> result) {
        if (node == null) {
            return;
        }
        if (node.isArray()) {
            node.forEach(child -> collectProducts(child, result));
            return;
        }
        if (!node.isObject()) {
            return;
        }
        JsonNode type = node.get("@type");
        if (type != null && (isProductType(type) || (type.isArray() && hasProductType(type)))) {
            result.add(node);
        }
        collectProducts(node.get("@graph"), result);
    }

    static JsonNode findProduct(Document doc) {
        for (Element script : doc.select("script[type=application/ld+json]")) {
            JsonNode root;
            try {
                root = LENIENT_JSON.readTree(script.data());
            } catch (JacksonException e) {
                continue; // a broken block of another type must not hide the Product block
            }
            JsonNode product = findProduct(root);
            if (product != null) {
                return product;
            }
        }
        return null;
    }

    private static JsonNode findProduct(JsonNode node) {
        if (node == null) {
            return null;
        }
        if (node.isArray()) {
            for (JsonNode child : node) {
                JsonNode found = findProduct(child);
                if (found != null) {
                    return found;
                }
            }
            return null;
        }
        if (!node.isObject()) {
            return null;
        }
        JsonNode type = node.get("@type");
        if (type != null && (isProductType(type) || (type.isArray() && hasProductType(type)))) {
            return node;
        }
        return findProduct(node.get("@graph"));
    }

    private static boolean hasProductType(JsonNode types) {
        for (JsonNode type : types) {
            if (isProductType(type)) {
                return true;
            }
        }
        return false;
    }

    private static boolean isProductType(JsonNode type) {
        return type.isString() && PRODUCT_TYPES.contains(type.asString());
    }

    /** A string, an array of strings or an {@code ImageObject}: the first URL. */
    static String imageUrl(JsonNode image) {
        JsonNode first = first(image);
        if (first == null) {
            return null;
        }
        String url = first.isObject() ? text(first.get("url")) : text(first);
        return ImportText.clean(url);
    }

    /** {@link Availability#isAvailable}: one reading of the stock status for every source. */
    static boolean isAvailable(String availability) {
        return Availability.isAvailable(availability);
    }

    /**
     * {@code additionalProperty} as label → value. Cher'17 swaps the fields
     * ({@code "name": "поліестер-100%", "value": "Матріал"}), so both orders are accepted.
     */
    static Map<String, String> additionalProperties(JsonNode properties) {
        Map<String, String> result = new LinkedHashMap<>();
        if (properties == null || !properties.isArray()) {
            return result;
        }
        for (JsonNode property : properties) {
            String name = ImportText.clean(text(property.get("name")));
            String value = ImportText.clean(text(property.get("value")));
            String label = propertyLabel(value);
            if (label != null && name != null) {
                result.putIfAbsent(label, name);
            } else if (propertyLabel(name) != null && value != null) {
                result.putIfAbsent(propertyLabel(name), value);
            }
        }
        return result;
    }

    private static String propertyLabel(String text) {
        if (text == null) {
            return null;
        }
        String lower = text.toLowerCase(Locale.ROOT);
        if (lower.equals("колір") || lower.equals("color") || lower.equals("colour")) {
            return "колір";
        }
        if (lower.startsWith("матеріал") || lower.startsWith("матріал") || lower.equals("склад")
                || lower.equals("material")) {
            return "матеріал";
        }
        return null;
    }

    /** {@code url} against the page's address; null when either is missing or not a URL. */
    private static String resolve(String pageUrl, String url) {
        if (url == null) {
            return null;
        }
        try {
            return java.net.URI.create(pageUrl).resolve(url.strip()).toString();
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    static JsonNode first(JsonNode node) {
        if (node == null || node.isNull()) {
            return null;
        }
        if (node.isArray()) {
            return node.isEmpty() ? null : node.get(0);
        }
        return node;
    }

    /** An object → one element; an array → its objects; else empty. */
    static List<JsonNode> list(JsonNode node) {
        List<JsonNode> result = new ArrayList<>();
        if (node == null || node.isNull()) {
            return result;
        }
        if (node.isArray()) {
            node.forEach(child -> {
                if (child.isObject()) {
                    result.add(child);
                }
            });
        } else if (node.isObject()) {
            result.add(node);
        }
        return result;
    }

    static String text(JsonNode node) {
        if (node == null || node.isNull() || node.isContainer()) {
            return null;
        }
        return node.asString();
    }

    private static String firstNonBlank(String a, String b) {
        String first = ImportText.clean(a);
        return first != null ? first : ImportText.clean(b);
    }
}
