package ua.fulla.catalogimport;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import ua.fulla.products.ModelKeys;
import ua.fulla.products.ProductColor;

/**
 * Colour switching: one source product with colour variants ({@link ImportedItem#colorVariants})
 * becomes one card per colour, linked by the model key {@code g:<external id>}. The importers and
 * the caps still count the product once (Crawl, the cap queries of ProductRepository); only the
 * storing splits it.
 *
 * <ul>
 *   <li>the first colour keeps the product's external ID, so its existing card (and the
 *       favourites and cart lines that point at it) stays;</li>
 *   <li>every other colour gets {@code <external id>~c<8 hex>} (a hash of the colour name);</li>
 *   <li>each card has its colour's name, price, photo, link, sizes and availability, and its
 *       colour first among its colours; the product's colours without a photo of their own
 *       follow on every card (shown, not clickable).</li>
 * </ul>
 */
final class ColorSplit {

    /** A card to store: the item for one colour (or the whole product) and its model key (or null). */
    record Part(ImportedItem item, String modelKey) {}

    private ColorSplit() {}

    static List<Part> parts(ImportedItem item) {
        List<ImportedItem.ColorVariant> variants = item.colorVariants();
        String modelKey = variants.size() < 2 ? null : ModelKeys.group(item.externalId());
        if (modelKey == null) {
            return List.of(new Part(item, null));
        }
        List<ProductColor> withoutPhoto = item.colors().stream()
            .filter(color -> variants.stream().noneMatch(v -> v.color().name().equalsIgnoreCase(color.name())))
            .toList();
        List<Part> parts = new ArrayList<>();
        for (int i = 0; i < variants.size(); i++) {
            ImportedItem.ColorVariant variant = variants.get(i);
            String externalId = i == 0 ? item.externalId() : colorId(item.externalId(), variant.color().name());
            if (externalId.length() > ImportText.EXTERNAL_ID_MAX) {
                continue;
            }
            List<ProductColor> colors = new ArrayList<>();
            colors.add(variant.color());
            colors.addAll(withoutPhoto);
            parts.add(new Part(new ImportedItem(externalId, item.brandName(), variant.name(), variant.priceUah(),
                variant.photoUrl(), variant.productUrl(), variant.available(), variant.sizes(), colors,
                item.material(), item.description(), item.sourceCategories()).withOldPrice(item.oldPriceUah()), modelKey));
        }
        return parts.size() < 2 ? List.of(new Part(item, null)) : parts;
    }

    /** {@code <id>~c<first 8 hex of SHA-256(colour in lower case)>}. */
    static String colorId(String externalId, String colorName) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256")
                .digest(colorName.strip().toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8));
            return externalId + "~c" + HexFormat.of().formatHex(hash, 0, 4);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
