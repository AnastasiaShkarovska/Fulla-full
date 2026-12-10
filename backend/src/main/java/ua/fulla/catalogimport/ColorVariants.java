package ua.fulla.catalogimport;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import ua.fulla.products.ProductColor;
import ua.fulla.products.ProductSize;

/**
 * Collects the colours of one source product, each with its own photo, link, name, price, sizes
 * and availability (colour switching on the open card). Every importer feeds it the rows it reads
 * — feed items / offers of one group, Shopify variants, JSON-LD {@code hasVariant} — and
 * {@link #build} returns the colours that can be shown on their own:
 *
 * <ul>
 *   <li>a row names exactly one colour (none, or «чорний, білий», is no colour of its own);</li>
 *   <li>the colour's first row has an {@code https} photo, a link, a name and a price;</li>
 *   <li>no other colour has the same photo — a shared photo would show the wrong colour, so
 *       every colour with it is left out (its circle stays a plain colour);</li>
 *   <li>at least two colours remain; otherwise none (the product stays one card).</li>
 * </ul>
 */
final class ColorVariants {

    private final Map<String, Acc> byColor = new LinkedHashMap<>();

    /** One colour's rows: the first one gives name, price, photo and link. */
    private static final class Acc {
        final ProductColor color;
        final String name;
        final Integer priceUah;
        final String photoUrl;
        final String productUrl;
        final Map<String, Boolean> sizes = new LinkedHashMap<>();
        final Map<String, Integer> quantities = new HashMap<>();
        final Set<String> sizesSeenTwice = new HashSet<>();
        boolean available;

        Acc(ProductColor color, String name, Integer priceUah, String photoUrl, String productUrl) {
            this.color = color;
            this.name = name;
            this.priceUah = priceUah;
            this.photoUrl = photoUrl;
            this.productUrl = productUrl;
        }
    }

    /**
     * One row of the product: its colour text, the name and price the source gives this row, its
     * photo and link, whether it can be ordered, and its size (null without one) with the items
     * left when the source states it (null otherwise).
     */
    void add(String colorText, String name, Integer priceUah, String photoUrl, String productUrl, boolean available,
            String size, Integer quantity) {
        List<ProductColor> colors = ImportText.colors(colorText);
        if (colors.size() != 1) {
            return;
        }
        ProductColor color = colors.getFirst();
        Acc acc = byColor.computeIfAbsent(color.name().toLowerCase(Locale.ROOT),
            key -> new Acc(color, name, priceUah, photoUrl, productUrl));
        acc.available |= available;
        String label = ImportText.clean(size);
        if (label != null) {
            if (acc.sizes.containsKey(label)) {
                acc.sizesSeenTwice.add(label);
                acc.quantities.remove(label);
            } else if (available && quantity != null) {
                acc.quantities.put(label, quantity);
            }
            acc.sizes.merge(label, available, Boolean::logicalOr);
        }
    }

    /** The colours that can be shown on their own (see the class comment); empty or two and more. */
    List<ImportedItem.ColorVariant> build() {
        Map<String, Integer> photoUses = new HashMap<>();
        for (Acc acc : byColor.values()) {
            if (acc.photoUrl != null) {
                photoUses.merge(acc.photoUrl, 1, Integer::sum);
            }
        }
        List<ImportedItem.ColorVariant> variants = new ArrayList<>();
        for (Acc acc : byColor.values()) {
            String name = ImportText.cardName(acc.name);
            if (name == null || acc.priceUah == null || !ImportText.isHttps(acc.photoUrl)
                    || !ImportText.isHttpUrl(acc.productUrl) || photoUses.get(acc.photoUrl) > 1) {
                continue;
            }
            List<ProductSize> sizes = new ArrayList<>();
            acc.sizes.forEach((label, inStock) -> sizes.add(new ProductSize(label, inStock,
                inStock && !acc.sizesSeenTwice.contains(label) ? acc.quantities.get(label) : null)));
            variants.add(new ImportedItem.ColorVariant(acc.color, name, acc.priceUah, acc.photoUrl, acc.productUrl,
                acc.available, sizes));
        }
        return variants.size() < 2 ? List.of() : List.copyOf(variants);
    }
}
