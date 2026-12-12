package ua.fulla.catalogimport;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.BinaryOperator;
import java.util.regex.Pattern;
import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamReader;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Element;
import ua.fulla.products.ProductColor;
import ua.fulla.products.ProductSize;

/**
 * A Google Merchant / Facebook catalogue XML feed (RSS or Atom with the {@code g:} namespace),
 * read with the JDK StAX parser (DTD and external entities off). Generic: used by the
 * Всі. Свої demo source (ADR-0014) and by the brand site import (ADR-0017). A feed has one
 * {@code <item>} per size and colour; the items of one product share {@code g:item_group_id}
 * (or, without it, {@code g:id}), which is the item's {@code externalId} here.
 */
final class MerchantFeed {

    private static final String G_NS = "http://base.google.com/ns/1.0";
    /** Optional stock counts of a Facebook catalogue feed, see {@link #quantity}. */
    private static final Set<String> STOCK_FIELDS = Set.of("quantity_to_sell_on_facebook", "inventory", "quantity");
    private static final Pattern MATERIAL_PREFIX = Pattern.compile("(?iu)^\\s*(склад|матеріал)\\s*:\\s*");

    /**
     * @param items   clothing products, at most {@code maxProducts}
     * @param links   the {@code g:link} of every product group of the feed (also beyond the
     *                cap when {@code scanAll}); used to tell which products the site still lists
     * @param skipped product groups that were not imported: not clothing, over the per-brand cap,
     *                not in UAH, or without a valid name, price, photo or link
     * @param report  the counts behind {@code skipped}, and the products the feed names in all
     */
    record Parsed(List<ImportedItem> items, Set<String> links, int skipped, Report report) {}

    /**
     * What the feed held (ADR-0017, addendum 2026-12-02): {@code total} product groups, and of the
     * ones not imported: not clothing, over the cap (the per-brand share or {@code maxProducts}),
     * a price not in UAH, no {@code https} photo, anything else invalid (no name, price or link, an
     * ID too long). {@code root}: the XML root element ({@code rss}, {@code feed}, or e.g.
     * {@code yml_catalog} for an unsupported Rozetka/Prom feed); null when the file had none.
     */
    record Report(int total, int notClothing, int overCap, int notUah, int noPhoto, int other, String root) {}

    private MerchantFeed() {}

    /**
     * Takes the first {@code maxProducts} product groups: clothing only ({@link ClothingFilter})
     * and at most {@code maxPerBrand} per {@code g:brand} value. The whole feed is always read:
     * the items of one product (its sizes) may be anywhere in the file, and every one of them is
     * merged into its group. {@code scanAll} only decides whether {@code links} lists the groups
     * beyond the cap as well.
     *
     * @param brandName {@code (g:brand, g:product_type)} → the brand name stored with the item
     */
    static Parsed parse(InputStream xml, int maxProducts, int maxPerBrand, boolean scanAll,
            BinaryOperator<String> brandName) throws IOException {
        XMLInputFactory factory = XMLInputFactory.newFactory();
        factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
        factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
        factory.setProperty(XMLInputFactory.IS_COALESCING, true);

        Map<String, Group> groups = new LinkedHashMap<>();
        Map<String, Integer> perBrand = new HashMap<>();
        Set<String> skipped = new HashSet<>();
        Set<String> links = new LinkedHashSet<>();
        Set<String> seenGroups = new HashSet<>();
        Set<String> allGroups = new HashSet<>();
        int notClothing = 0;
        int overCap = 0;
        String root = null;
        boolean capReached = false;
        try {
            XMLStreamReader reader = factory.createXMLStreamReader(xml);
            try {
                Map<String, String> fields = null;
                while (reader.hasNext()) {
                    int event = reader.next();
                    if (event == XMLStreamConstants.START_ELEMENT) {
                        String local = reader.getLocalName();
                        if (root == null) {
                            root = local;
                        }
                        if (("item".equals(local) || "entry".equals(local)) && fields == null) {
                            fields = new HashMap<>();
                        } else if (fields != null && (G_NS.equals(reader.getNamespaceURI())
                                || STOCK_FIELDS.contains(local))) {
                            // The stock fields of a Facebook feed come with or without «g:».
                            fields.put(local, reader.getElementText());
                        }
                    } else if (event == XMLStreamConstants.END_ELEMENT && fields != null
                            && ("item".equals(reader.getLocalName()) || "entry".equals(reader.getLocalName()))) {
                        String groupId = firstNonBlank(fields.get("item_group_id"), fields.get("id"));
                        boolean newGroup = groupId != null && allGroups.add(groupId);
                        if (groupId != null && (scanAll || !capReached) && seenGroups.add(groupId)) {
                            String link = ImportText.clean(fields.get("link"));
                            if (link != null) {
                                links.add(link);
                            }
                        }
                        Group group = groupId == null ? null : groups.get(groupId);
                        if (group != null) {
                            // Another size/colour of a chosen product. Feeds don't keep a product's
                            // items together (Всі. Свої lists a new size of a model far down the
                            // file), so they are collected from the whole feed, also after the cap.
                            group.add(fields);
                        } else if (groupId != null && !skipped.contains(groupId) && !capReached) {
                            if (groups.size() >= maxProducts) {
                                // No new products from here on; the rest is read for the sizes
                                // of the chosen ones (and, with scanAll, the links).
                                capReached = true;
                                overCap++;
                            } else {
                                // Clothing only; the rest doesn't use up the brand's share.
                                String brandKey = String.valueOf(ImportText.clean(fields.get("brand")))
                                    .toLowerCase(Locale.ROOT);
                                if (!isClothing(fields, groupId)) {
                                    skipped.add(groupId);
                                    notClothing++;
                                } else if (perBrand.merge(brandKey, 1, Integer::sum) > maxPerBrand) {
                                    skipped.add(groupId);
                                    overCap++;
                                } else {
                                    group = new Group(groupId.strip(), fields);
                                    groups.put(groupId, group);
                                    group.add(fields);
                                }
                            }
                        } else if (newGroup && capReached) {
                            overCap++;
                        }
                        fields = null;
                    }
                }
            } finally {
                reader.close();
            }
        } catch (XMLStreamException e) {
            throw new IOException("Feed is not valid XML: " + e.getMessage(), e);
        }

        List<ImportedItem> items = new ArrayList<>();
        int notUah = 0;
        int noPhoto = 0;
        int other = 0;
        for (Group group : groups.values()) {
            ImportedItem item = group.toItem(brandName);
            if (item != null) {
                items.add(item);
                continue;
            }
            switch (group.rejection()) {
                case NOT_UAH -> notUah++;
                case NO_PHOTO -> noPhoto++;
                default -> other++;
            }
        }
        int invalid = notUah + noPhoto + other;
        return new Parsed(items, links, skipped.size() + invalid,
            new Report(allGroups.size(), notClothing, overCap, notUah, noPhoto, other, root));
    }

    /** All feed items of one product (one per size/colour). The first one gives name, photo and link. */
    private static final class Group {
        private final String groupId;
        private final Map<String, String> first;
        private final Map<String, Boolean> sizes = new LinkedHashMap<>();
        /** A size's items left, when the feed states it (and the size is listed once); else absent. */
        private final Map<String, Integer> quantities = new HashMap<>();
        private final Set<String> sizesSeenTwice = new HashSet<>();
        private final List<ProductColor> colors = new ArrayList<>();
        /** Each colour's own photo, link, name, price and sizes (colour switching). */
        private final ColorVariants variants = new ColorVariants();
        private boolean anyAvailable;

        Group(String groupId, Map<String, String> first) {
            this.groupId = groupId;
            this.first = first;
        }

        void add(Map<String, String> fields) {
            boolean available = isInStock(fields.get("availability"));
            anyAvailable |= available;
            String size = ImportText.clean(fields.get("size"));
            if (size != null) {
                if (sizes.containsKey(size)) {
                    // The same size twice (two colours): its count is unknown.
                    sizesSeenTwice.add(size);
                    quantities.remove(size);
                } else {
                    Integer quantity = available ? quantity(fields) : null;
                    if (quantity != null) {
                        quantities.put(size, quantity);
                    }
                }
                sizes.merge(size, available, Boolean::logicalOr);
            }
            String rawPrice = firstNonBlank(fields.get("sale_price"), fields.get("price"));
            variants.add(fields.get("color"), productName(fields.get("title"), groupId, fields.get("brand")),
                ImportText.isUahPrice(rawPrice) ? ImportText.priceUah(rawPrice) : null,
                ImportText.clean(fields.get("image_link")), ImportText.clean(fields.get("link")), available, size,
                available ? quantity(fields) : null);
            for (ProductColor color : ImportText.colors(fields.get("color"))) {
                boolean known = colors.stream().anyMatch(c -> c.name().equalsIgnoreCase(color.name()));
                if (!known) {
                    colors.add(color);
                }
            }
        }

        enum Rejection { NOT_UAH, NO_PHOTO, OTHER }

        /** Why {@link #toItem} gave null: the same checks, in its order. */
        Rejection rejection() {
            if (groupId.length() > ImportText.EXTERNAL_ID_MAX) {
                return Rejection.OTHER;
            }
            String rawPrice = firstNonBlank(first.get("sale_price"), first.get("price"));
            if (rawPrice != null && !ImportText.isUahPrice(rawPrice)) {
                return Rejection.NOT_UAH;
            }
            if (!ImportText.isHttps(ImportText.clean(first.get("image_link")))) {
                return Rejection.NO_PHOTO;
            }
            return Rejection.OTHER;
        }

        /** Null when the item can't be a valid card (no name, price outside 1…1 000 000 or not UAH, no https photo). */
        ImportedItem toItem(BinaryOperator<String> brandName) {
            if (groupId.length() > ImportText.EXTERNAL_ID_MAX) {
                return null;
            }
            String brand = brandName.apply(first.get("brand"), first.get("product_type"));
            String name = ImportText.cardName(productName(first.get("title"), groupId, first.get("brand")));
            // The price the buyer pays now: the sale price when there is one.
            String rawPrice = firstNonBlank(first.get("sale_price"), first.get("price"));
            Integer price = ImportText.isUahPrice(rawPrice) ? ImportText.priceUah(rawPrice) : null;
            String photoUrl = ImportText.clean(first.get("image_link"));
            String productUrl = ImportText.clean(first.get("link"));
            if (name == null || price == null || !ImportText.isHttps(photoUrl) || !ImportText.isHttpUrl(productUrl)) {
                return null;
            }
            List<ProductSize> sizeList = new ArrayList<>();
            sizes.forEach((label, available) -> sizeList.add(new ProductSize(label, available,
                available && !sizesSeenTwice.contains(label) ? quantities.get(label) : null)));
            String descriptionHtml = first.get("description");
            return new ImportedItem(
                groupId,
                brand,
                name,
                price,
                photoUrl,
                productUrl,
                anyAvailable,
                sizeList,
                colors,
                material(first.get("material"), descriptionHtml),
                ImportText.plainText(descriptionHtml, ImportText.DESCRIPTION_MAX),
                ImportedItem.categories(ImportText.clean(first.get("product_type")),
                    ImportText.clean(first.get("google_product_category"))))
                .withColorVariants(variants.build())
                // With a sale price, g:price is the price before the sale.
                .withOldPrice(first.get("sale_price") != null && ImportText.isUahPrice(first.get("price"))
                    ? ImportText.priceUah(first.get("price")) : null);
        }
    }

    /**
     * Items left from the optional stock fields of a Facebook catalogue feed
     * ({@code quantity_to_sell_on_facebook}, {@code inventory}) or {@code g:quantity} (ADR-0014,
     * addendum 2026-12-02 (3)); null when none is a whole number ≥ 0. Google Merchant itself has no
     * stock count.
     */
    static Integer quantity(Map<String, String> fields) {
        for (String name : List.of("quantity_to_sell_on_facebook", "inventory", "quantity")) { // STOCK_FIELDS, in order
            String raw = ImportText.clean(fields.get(name));
            if (raw != null && raw.matches("\\d{1,6}")) {
                return Integer.parseInt(raw);
            }
        }
        return null;
    }

    /** {@link ClothingFilter} on the cleaned name, {@code g:product_type} and {@code g:google_product_category}. */
    private static boolean isClothing(Map<String, String> fields, String groupId) {
        return ClothingFilter.isClothing(
            productName(fields.get("title"), groupId.strip(), fields.get("brand")),
            ImportText.clean(fields.get("product_type")),
            ImportText.clean(fields.get("google_product_category")));
    }

    /**
     * {@link Availability}: {@code in_stock}, {@code preorder}, {@code backorder} can be ordered;
     * {@code out_of_stock} can't. An item without {@code g:availability} counts as in stock.
     */
    private static boolean isInStock(String availability) {
        return Availability.isAvailable(availability);
    }

    /**
     * Titles may look like «Футболка сіра з принтом Barricade Розмір L P-211-316-0064»: the group
     * ID, the size and the trailing raw {@code g:brand} value are removed.
     */
    static String productName(String title, String groupId, String brand) {
        String name = ImportText.clean(title);
        if (name == null) {
            return null;
        }
        if (name.endsWith(groupId)) {
            name = name.substring(0, name.length() - groupId.length()).strip();
        }
        int size = name.lastIndexOf(" Розмір ");
        if (size > 0) {
            name = name.substring(0, size).strip();
        }
        // Before «Розмір» comes the raw g:brand value (a brand name or the product type).
        String rawBrand = ImportText.clean(brand);
        if (rawBrand != null
                && name.toLowerCase(Locale.ROOT).endsWith(" " + rawBrand.toLowerCase(Locale.ROOT))) {
            name = name.substring(0, name.length() - rawBrand.length()).strip();
        }
        return name;
    }

    /** {@code g:material} without «Склад:»; if empty, the composition line of the description. */
    static String material(String material, String descriptionHtml) {
        String value = ImportText.clean(material);
        if (value != null) {
            value = MATERIAL_PREFIX.matcher(value).replaceFirst("");
        }
        if ((value == null || value.isEmpty()) && descriptionHtml != null) {
            for (Element li : Jsoup.parse(descriptionHtml).select("li")) {
                String text = ImportText.clean(li.text());
                if (text == null) {
                    continue;
                }
                String lower = text.toLowerCase(Locale.ROOT);
                if (lower.startsWith("material composition") || lower.startsWith("склад")
                        || lower.startsWith("матеріал")) {
                    int colon = text.indexOf(':');
                    value = colon >= 0 ? text.substring(colon + 1).strip() : text;
                    break;
                }
            }
        }
        return ImportText.limit(value, ImportText.MATERIAL_MAX);
    }

    static String firstNonBlank(String a, String b) {
        String first = ImportText.clean(a);
        return first != null ? first : ImportText.clean(b);
    }
}
