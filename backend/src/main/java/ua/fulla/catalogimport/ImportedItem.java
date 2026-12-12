package ua.fulla.catalogimport;

import java.util.Arrays;
import java.util.List;
import java.util.Objects;
import ua.fulla.products.CategoryClassifier;
import ua.fulla.products.GenderClassifier;
import ua.fulla.products.ProductCategory;
import ua.fulla.products.ProductColor;
import ua.fulla.products.ProductGender;
import ua.fulla.products.ProductSize;

/**
 * One product as read from a source, already cleaned: name ≤ 100 chars, price 1…1 000 000 UAH,
 * {@code https://} photo URL, plain-text material and description. Lists are never null.
 */
record ImportedItem(
        String externalId,
        String brandName,
        String name,
        int priceUah,
        String photoUrl,
        String productUrl,
        boolean available,
        List<ProductSize> sizes,
        List<ProductColor> colors,
        String material,
        String description,
        /**
         * The source's own category texts, most trusted first (Shopify {@code product_type}, feed
         * {@code g:product_type} and {@code g:google_product_category}, JSON-LD {@code category});
         * CategoryClassifier tries them before the name (ADR-0019). Never null, may be empty.
         */
        List<String> sourceCategories,
        /**
         * Colour switching: the product's colours that each have their own photo (and link,
         * sizes, availability) at the source, in source order — at least two, else empty
         * ({@link ColorVariants}). With them the item is stored as one card per colour
         * (CatalogSyncService); a colour without its own photo stays a plain colour of the cards.
         */
        List<ColorVariant> colorVariants,
        /** The source's price before its sale (Shopify compare_at_price, a feed's old price); null when none. */
        Integer oldPriceUah) {

    /** One colour of a product with its own photo at the source. */
    record ColorVariant(ProductColor color, String name, int priceUah, String photoUrl, String productUrl,
            boolean available, List<ProductSize> sizes) {
        ColorVariant {
            sizes = List.copyOf(sizes);
        }
    }

    ImportedItem {
        sizes = List.copyOf(sizes);
        colors = List.copyOf(colors);
        sourceCategories = sourceCategories == null ? List.of() : List.copyOf(sourceCategories);
        colorVariants = colorVariants == null ? List.of() : List.copyOf(colorVariants);
        // Only a real old price counts: higher than the price and within the price range.
        if (oldPriceUah != null && (oldPriceUah <= priceUah || oldPriceUah > 1_000_000)) {
            oldPriceUah = null;
        }
    }

    ImportedItem(String externalId, String brandName, String name, int priceUah, String photoUrl,
            String productUrl, boolean available, List<ProductSize> sizes, List<ProductColor> colors,
            String material, String description, List<String> sourceCategories, List<ColorVariant> colorVariants) {
        this(externalId, brandName, name, priceUah, photoUrl, productUrl, available, sizes, colors, material,
            description, sourceCategories, colorVariants, null);
    }

    /** This item with the source's old price (ignored unless it is higher than the price). */
    ImportedItem withOldPrice(Integer old) {
        return new ImportedItem(externalId, brandName, name, priceUah, photoUrl, productUrl, available, sizes,
            colors, material, description, sourceCategories, colorVariants, old);
    }

    /** An item without colour variants. */
    ImportedItem(String externalId, String brandName, String name, int priceUah, String photoUrl,
            String productUrl, boolean available, List<ProductSize> sizes, List<ProductColor> colors,
            String material, String description, List<String> sourceCategories) {
        this(externalId, brandName, name, priceUah, photoUrl, productUrl, available, sizes, colors, material,
            description, sourceCategories, List.of());
    }

    /** This item with these colour variants (fewer than two = none). */
    ImportedItem withColorVariants(List<ColorVariant> variants) {
        return new ImportedItem(externalId, brandName, name, priceUah, photoUrl, productUrl, available, sizes,
            colors, material, description, sourceCategories, variants.size() < 2 ? List.of() : variants,
            oldPriceUah);
    }

    /** An item without category data from the source: the name alone decides. */
    ImportedItem(String externalId, String brandName, String name, int priceUah, String photoUrl,
            String productUrl, boolean available, List<ProductSize> sizes, List<ProductColor> colors,
            String material, String description) {
        this(externalId, brandName, name, priceUah, photoUrl, productUrl, available, sizes, colors, material,
            description, List.of(), List.of());
    }

    /** The given category texts without nulls and blanks, in order. */
    static List<String> categories(String... texts) {
        return Arrays.stream(texts).filter(Objects::nonNull).filter(t -> !t.isBlank()).toList();
    }

    /** ADR-0019: the category of the item, from the source's data first, then the name. */
    ProductCategory category() {
        return CategoryClassifier.classify(sourceCategories, name);
    }

    /**
     * Who the item is for: the source's category texts, the product URL, the name and the
     * description must agree (GenderClassifier); a source's default-gender is applied by
     * CatalogSyncService instead.
     */
    ProductGender gender() {
        return GenderClassifier.classify(sourceCategories, productUrl, name, description, category());
    }
}
