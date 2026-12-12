package ua.fulla.catalogimport;

import java.net.URI;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import ua.fulla.products.ProductColor;
import ua.fulla.products.ProductSize;

/**
 * Shopify's public {@code /products.json} (ADR-0017): {@code products[]} with {@code handle},
 * {@code title}, {@code body_html}, {@code product_type}, {@code variants[]} (price,
 * {@code available}, {@code option1…3}), {@code options[]} and {@code images[]}. Prices are
 * taken as UAH (the file names no currency; Ukrainian shops sell in UAH).
 */
final class ShopifyProducts {

    /**
     * @param items   clothing products, at most {@code maxProducts}
     * @param links   {@code <base>/products/<handle>} of every product in the file
     * @param skipped products of the file that were read but not imported
     * @param total   products in the file (a full page means there may be more pages)
     */
    record Parsed(List<ImportedItem> items, Set<String> links, int skipped, int total) {}

    private ShopifyProducts() {}

    /** Null when the text is not a Shopify {@code products.json} (e.g. an HTML page or a 404 page). */
    static Parsed parse(String json, URI baseUrl, String brandName, int maxProducts) {
        JsonNode root;
        try {
            root = JsonLdProducts.LENIENT_JSON.readTree(json);
        } catch (JacksonException e) {
            return null;
        }
        JsonNode products = root == null ? null : root.get("products");
        if (products == null || !products.isArray()) {
            return null;
        }
        List<ImportedItem> items = new ArrayList<>();
        Set<String> links = new LinkedHashSet<>();
        DuplicateFilter duplicates = new DuplicateFilter();
        int skipped = 0;
        for (JsonNode product : products) {
            String handle = ImportText.clean(JsonLdProducts.text(product.get("handle")));
            if (handle == null) {
                continue;
            }
            String productUrl = baseUrl.resolve("/products/" + handle).toString();
            links.add(productUrl);
            if (items.size() >= maxProducts) {
                continue;
            }
            if (!duplicates.firstTime(productUrl, productUrl, skus(product))) {
                continue; // the same handle or variant SKU as an earlier product: listed once
            }
            ImportedItem item = toItem(product, productUrl, brandName);
            if (item == null) {
                skipped++;
            } else {
                items.add(item);
            }
        }
        return new Parsed(items, links, skipped, products.size());
    }

    private static ImportedItem toItem(JsonNode product, String productUrl, String brandName) {
        String name = ImportText.cardName(JsonLdProducts.text(product.get("title")));
        String type = ImportText.clean(JsonLdProducts.text(product.get("product_type")));
        if (!ClothingFilter.isClothing(name, type, null)) {
            return null;
        }
        List<JsonNode> variants = JsonLdProducts.list(product.get("variants"));
        Integer price = null;
        Integer oldPrice = null;
        boolean anyAvailable = false;
        for (JsonNode variant : variants) {
            Integer p = ImportText.priceUah(JsonLdProducts.text(variant.get("price")));
            boolean available = isAvailable(variant);
            anyAvailable |= available;
            // The lowest price among the sizes in stock; the first price when none is in stock.
            if (p != null && (price == null || (available && p < price))) {
                price = p;
                // The shop's own sale: compare_at_price of the same variant (null / "" when none).
                oldPrice = ImportText.priceUah(JsonLdProducts.text(variant.get("compare_at_price")));
            }
        }
        String photoUrl = photo(product);
        if (name == null || price == null || !ImportText.isHttps(photoUrl)) {
            return null;
        }
        // The size may be any of option1…3 (Gunia: «Колір», then «Розмір»), found by its name or
        // by size-like values; never the colour (ShopifyOptions).
        List<ProductSize> sizeList = ShopifyOptions.sizes(product);
        int colorOption = ShopifyOptions.colorPosition(product);
        Set<String> colorNames = new LinkedHashSet<>();
        for (JsonNode variant : variants) {
            if (colorOption > 0) {
                String color = ImportText.clean(JsonLdProducts.text(variant.get("option" + colorOption)));
                if (color != null) {
                    colorNames.add(color);
                }
            }
        }
        List<ProductColor> colors = ImportText.colors(String.join(", ", colorNames));
        return new ImportedItem(
            productUrl,
            brandName,
            name,
            price,
            photoUrl,
            productUrl,
            anyAvailable || variants.isEmpty(),
            sizeList,
            colors,
            null,
            ImportText.plainText(JsonLdProducts.text(product.get("body_html")), ImportText.DESCRIPTION_MAX),
            ImportedItem.categories(type))
            .withColorVariants(colorVariants(product, variants, name, productUrl, colorOption))
            .withOldPrice(oldPrice);
    }

    /**
     * Colour switching: each colour of the product with its variant's own image
     * ({@code featured_image}, or the image whose {@code variant_ids} name the variant) and its
     * own link {@code /products/<handle>?variant=<id>}. A variant without an image of its own has
     * no colour of its own (ColorVariants).
     */
    private static List<ImportedItem.ColorVariant> colorVariants(JsonNode product, List<JsonNode> variants, String name,
            String productUrl, int colorOption) {
        if (colorOption <= 0) {
            return List.of();
        }
        int sizeOption = ShopifyOptions.sizePosition(product);
        ColorVariants colors = new ColorVariants();
        for (JsonNode variant : variants) {
            String id = ImportText.clean(JsonLdProducts.text(variant.get("id")));
            String size = sizeOption > 0 ? JsonLdProducts.text(variant.get("option" + sizeOption)) : null;
            colors.add(JsonLdProducts.text(variant.get("option" + colorOption)), name,
                ImportText.priceUah(JsonLdProducts.text(variant.get("price"))), variantImage(product, variant, id),
                id == null ? null : productUrl + "?variant=" + id, isAvailable(variant), size, null);
        }
        return colors.build();
    }

    /** The variant's own image: {@code featured_image.src}, else an image listing its ID; null without one. */
    private static String variantImage(JsonNode product, JsonNode variant, String variantId) {
        JsonNode featured = variant.get("featured_image");
        String src = featured != null && featured.isObject() ? JsonLdProducts.text(featured.get("src")) : null;
        if (src == null && variantId != null) {
            for (JsonNode image : JsonLdProducts.list(product.get("images"))) {
                JsonNode ids = image.get("variant_ids");
                if (ids != null && ids.isArray()) {
                    for (JsonNode id : ids) {
                        if (variantId.equals(ImportText.clean(JsonLdProducts.text(id)))) {
                            src = JsonLdProducts.text(image.get("src"));
                        }
                    }
                }
                if (src != null) {
                    break;
                }
            }
        }
        src = ImportText.clean(src);
        if (src != null && src.startsWith("//")) {
            src = "https:" + src;
        }
        return src;
    }

    /** The {@code sku} of every variant (blank ones left out). */
    private static List<String> skus(JsonNode product) {
        List<String> skus = new ArrayList<>();
        for (JsonNode variant : JsonLdProducts.list(product.get("variants"))) {
            String sku = ImportText.clean(JsonLdProducts.text(variant.get("sku")));
            if (sku != null) {
                skus.add(sku);
            }
        }
        return skus;
    }

    private static boolean isAvailable(JsonNode variant) {
        return ShopifyOptions.isAvailable(variant);
    }

    /** {@code images[0].src}; Shopify may give {@code //cdn.shopify.com/…} without a scheme. */
    private static String photo(JsonNode product) {
        JsonNode image = JsonLdProducts.first(product.get("images"));
        String src = image == null ? null
            : ImportText.clean(image.isObject() ? JsonLdProducts.text(image.get("src")) : JsonLdProducts.text(image));
        if (src != null && src.startsWith("//")) {
            src = "https:" + src;
        }
        return src;
    }
}
