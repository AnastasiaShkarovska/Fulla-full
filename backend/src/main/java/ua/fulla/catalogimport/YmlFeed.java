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
import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamReader;
import ua.fulla.products.ProductColor;
import ua.fulla.products.ProductSize;

/**
 * A Rozetka / Prom YML feed ({@code <yml_catalog><shop><currencies/><categories/><offers/>}), the
 * export of Horoshop, Prom, KeyCRM and the like (ADR-0017, addendum 2026-12-02 (2)). Read with
 * StAX from the bytes, so the encoding comes from the XML declaration (often windows-1251).
 *
 * <ul>
 *   <li>name: {@code name_ua}, else {@code name}, else {@code model}; description:
 *       {@code description_ua}, else {@code description} (HTML / CDATA to plain text);</li>
 *   <li>price: {@code price} in the offer's {@code currencyId}; only hryvnias are taken (UAH /
 *       ГРН), like every other feed; {@code oldprice} / {@code price_old} is the price before the
 *       shop's sale (kept only when it is higher);</li>
 *   <li>link: {@code url}; photo: the first {@code picture} (FULLA keeps one photo per card);</li>
 *   <li>availability: the attribute {@code available} and, when given, {@code stock_quantity} /
 *       {@code quantity_in_stock} (0 = sold out);</li>
 *   <li>variants: offers with the same {@code group_id} are one product; its sizes and colours
 *       come from {@code <param name="Розмір|Размер|Size">} and {@code <param
 *       name="Колір|Цвет|Color">}, each size available when its offer is;</li>
 *   <li>category: the full path of {@code <categories>} by {@code parentId} («Жінкам › Одяг ›
 *       Сукні»), used like {@code g:product_type}; then the name. Not clothing is skipped
 *       ({@link ClothingFilter}).</li>
 * </ul>
 * The result is the same as {@link MerchantFeed}'s, so the import and its report treat both alike.
 */
final class YmlFeed {

    /** The root element that marks a YML feed. */
    static final String ROOT = "yml_catalog";
    /** Between the levels of a category path. */
    static final String PATH_SEPARATOR = " › ";

    private static final Set<String> HRYVNIA = Set.of("UAH", "ГРН", "RUR_UAH");
    private static final int MAX_CATEGORY_DEPTH = 20;

    private YmlFeed() {}

    /** One {@code <offer>}: its attributes, its single-value elements, its pictures and params. */
    private record Offer(String id, String groupId, String availableAttr, Map<String, String> fields,
            List<String> pictures, List<Map.Entry<String, String>> params) {}

    /** One {@code <category id parentId>}: its name and its parent's id (null at the top). */
    record Category(String name, String parentId) {}

    /**
     * Reads the whole feed: every offer, grouped by {@code group_id} (or its own {@code id}), at
     * most {@code maxProducts} products.
     *
     * @param brandName {@code (vendor, category path)} → the brand name stored with the item
     */
    static MerchantFeed.Parsed parse(InputStream xml, int maxProducts, BinaryOperator<String> brandName)
            throws IOException {
        Map<String, String> currencies = new HashMap<>();
        Map<String, Category> categories = new HashMap<>();
        List<Offer> offers = new ArrayList<>();
        try {
            XMLStreamReader reader = factory().createXMLStreamReader(xml);
            try {
                read(reader, currencies, categories, offers);
            } finally {
                reader.close();
            }
        } catch (XMLStreamException e) {
            throw new IOException("Feed is not valid XML: " + e.getMessage(), e);
        }

        Map<String, List<Offer>> groups = new LinkedHashMap<>();
        for (Offer offer : offers) {
            String key = firstNonBlank(offer.groupId(), offer.id());
            if (key != null) {
                groups.computeIfAbsent(key.strip(), k -> new ArrayList<>()).add(offer);
            }
        }

        List<ImportedItem> items = new ArrayList<>();
        Set<String> links = new LinkedHashSet<>();
        int notClothing = 0;
        int overCap = 0;
        int notUah = 0;
        int noPhoto = 0;
        int other = 0;
        for (Map.Entry<String, List<Offer>> entry : groups.entrySet()) {
            String groupId = entry.getKey();
            List<Offer> group = entry.getValue();
            Offer first = group.getFirst();
            String link = ImportText.clean(first.fields().get("url"));
            if (link != null) {
                links.add(link);
            }
            String path = categoryPath(first.fields().get("categoryid"), categories);
            String name = ImportText.cardName(firstNonBlank(first.fields().get("name_ua"),
                first.fields().get("name"), first.fields().get("model")));
            if (!ClothingFilter.isClothing(name, path, null)) {
                notClothing++;
                continue;
            }
            if (items.size() >= maxProducts) {
                overCap++;
                continue;
            }
            Integer price = priceUah(first, currencies);
            String photo = first.pictures().isEmpty() ? null : ImportText.clean(first.pictures().getFirst());
            if (groupId.length() > ImportText.EXTERNAL_ID_MAX || name == null) {
                other++;
            } else if (price == null && !isHryvnia(first, currencies)) {
                notUah++;
            } else if (!ImportText.isHttps(photo)) {
                noPhoto++;
            } else if (price == null || !ImportText.isHttpUrl(link)) {
                other++;
            } else {
                items.add(toItem(groupId, group, first, name, price, photo, link, path, brandName, currencies));
            }
        }
        int skipped = notClothing + overCap + notUah + noPhoto + other;
        return new MerchantFeed.Parsed(items, links, skipped,
            new MerchantFeed.Report(groups.size(), notClothing, overCap, notUah, noPhoto, other, ROOT));
    }

    private static ImportedItem toItem(String groupId, List<Offer> group, Offer first, String name, int price,
            String photo, String link, String path, BinaryOperator<String> brandName,
            Map<String, String> currencies) {
        Map<String, ProductSize> sizes = new LinkedHashMap<>();
        List<ProductColor> colors = new ArrayList<>();
        ColorVariants variants = new ColorVariants();
        boolean anyAvailable = false;
        for (Offer offer : group) {
            boolean available = isAvailable(offer);
            anyAvailable |= available;
            String size = param(offer, "розмір", "размер", "size");
            // Colour switching: each colour's own offer gives its photo, link, name and price.
            variants.add(param(offer, "колір", "цвет", "color", "colour"),
                firstNonBlank(offer.fields().get("name_ua"), offer.fields().get("name"), offer.fields().get("model")),
                priceUah(offer, currencies), offer.pictures().isEmpty() ? null : ImportText.clean(offer.pictures().getFirst()),
                ImportText.clean(offer.fields().get("url")), available, size, available ? quantity(offer) : null);
            if (size != null) {
                Integer quantity = quantity(offer);
                ProductSize known = sizes.get(size);
                boolean inStock = available || (known != null && known.available());
                sizes.put(size, new ProductSize(size, inStock, inStock ? quantity : null));
            }
            for (ProductColor color : ImportText.colors(param(offer, "колір", "цвет", "color", "colour"))) {
                if (colors.stream().noneMatch(c -> c.name().equalsIgnoreCase(color.name()))) {
                    colors.add(color);
                }
            }
        }
        String descriptionHtml = firstNonBlank(first.fields().get("description_ua"), first.fields().get("description"));
        String leaf = path == null ? null
            : path.substring(path.lastIndexOf(PATH_SEPARATOR) < 0 ? 0
                : path.lastIndexOf(PATH_SEPARATOR) + PATH_SEPARATOR.length()).strip();
        return new ImportedItem(
            groupId,
            brandName.apply(ImportText.clean(first.fields().get("vendor")), path),
            name,
            price,
            photo,
            link,
            anyAvailable,
            new ArrayList<>(sizes.values()),
            colors,
            MerchantFeed.material(param(first, "склад", "матеріал", "материал", "material"), descriptionHtml),
            ImportText.plainText(descriptionHtml, ImportText.DESCRIPTION_MAX),
            ImportedItem.categories(path, leaf))
            .withColorVariants(variants.build())
            .withOldPrice(oldPriceUah(first, currencies));
    }

    // ---------- reading ----------

    private static XMLInputFactory factory() {
        XMLInputFactory factory = XMLInputFactory.newFactory();
        factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
        factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
        factory.setProperty(XMLInputFactory.IS_COALESCING, true);
        return factory;
    }

    private static void read(XMLStreamReader reader, Map<String, String> currencies,
            Map<String, Category> categories, List<Offer> offers) throws XMLStreamException {
        Offer offer = null;
        while (reader.hasNext()) {
            int event = reader.next();
            if (event == XMLStreamConstants.START_ELEMENT) {
                String element = reader.getLocalName().toLowerCase(Locale.ROOT);
                if (offer != null) {
                    switch (element) {
                        case "picture" -> addIfPresent(offer.pictures(), text(reader));
                        case "param" -> {
                            String paramName = reader.getAttributeValue(null, "name");
                            String value = text(reader);
                            if (paramName != null && value != null && !value.isBlank()) {
                                offer.params().add(Map.entry(paramName.strip(), value.strip()));
                            }
                        }
                        default -> {
                            String text = text(reader);
                            // The first value of an element counts (a feed may repeat some).
                            offer.fields().putIfAbsent(element, text);
                        }
                    }
                } else if ("offer".equals(element)) {
                    offer = new Offer(reader.getAttributeValue(null, "id"),
                        firstNonBlank(reader.getAttributeValue(null, "group_id"),
                            reader.getAttributeValue(null, "groupId")),
                        reader.getAttributeValue(null, "available"),
                        new HashMap<>(), new ArrayList<>(), new ArrayList<>());
                } else if ("currency".equals(element)) {
                    String id = reader.getAttributeValue(null, "id");
                    if (id != null) {
                        currencies.put(id.strip().toUpperCase(Locale.ROOT),
                            String.valueOf(reader.getAttributeValue(null, "rate")).strip());
                    }
                } else if ("category".equals(element)) {
                    String id = reader.getAttributeValue(null, "id");
                    String parent = reader.getAttributeValue(null, "parentId");
                    String name = ImportText.clean(text(reader));
                    if (id != null && name != null) {
                        categories.put(id.strip(), new Category(name, parent == null ? null : parent.strip()));
                    }
                }
            } else if (event == XMLStreamConstants.END_ELEMENT && offer != null
                    && "offer".equalsIgnoreCase(reader.getLocalName())) {
                offers.add(offer);
                offer = null;
            }
        }
    }

    /**
     * The text of the current element up to its end; the text of nested elements is skipped, so
     * a block such as {@code <delivery-options><option …/></delivery-options>} inside an offer
     * never breaks the reading (StAX's getElementText() would throw).
     */
    private static String text(XMLStreamReader reader) throws XMLStreamException {
        StringBuilder text = new StringBuilder();
        int depth = 1;
        while (depth > 0 && reader.hasNext()) {
            int event = reader.next();
            if (event == XMLStreamConstants.START_ELEMENT) {
                depth++;
            } else if (event == XMLStreamConstants.END_ELEMENT) {
                depth--;
            } else if (depth == 1 && (event == XMLStreamConstants.CHARACTERS
                    || event == XMLStreamConstants.CDATA || event == XMLStreamConstants.SPACE)) {
                text.append(reader.getText());
            }
        }
        return text.toString();
    }

    private static void addIfPresent(List<String> list, String value) {
        if (value != null && !value.isBlank()) {
            list.add(value.strip());
        }
    }

    // ---------- fields ----------

    /** «Жінкам › Одяг › Сукні» from the offer's {@code categoryId} up its parents; null without one. */
    static String categoryPath(String categoryId, Map<String, Category> categories) {
        List<String> names = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        String id = categoryId == null ? null : categoryId.strip();
        while (id != null && seen.add(id) && names.size() < MAX_CATEGORY_DEPTH) {
            Category category = categories.get(id);
            if (category == null) {
                break;
            }
            names.addFirst(category.name());
            id = category.parentId();
        }
        return names.isEmpty() ? null : String.join(PATH_SEPARATOR, names);
    }

    /** The offer's currency is the hryvnia: UAH / ГРН, or no currency given at all. */
    private static boolean isHryvnia(Offer offer, Map<String, String> currencies) {
        String id = ImportText.clean(offer.fields().get("currencyid"));
        if (id == null) {
            // No currencyId: the shop's only currency, when that is the hryvnia (or none listed).
            return currencies.isEmpty() || currencies.keySet().stream().allMatch(HRYVNIA::contains);
        }
        return HRYVNIA.contains(id.toUpperCase(Locale.ROOT));
    }

    /** The price in whole hryvnias (half up), or null when it is not in hryvnias or not a valid price. */
    private static Integer priceUah(Offer offer, Map<String, String> currencies) {
        if (!isHryvnia(offer, currencies)) {
            return null;
        }
        return ImportText.priceUah(offer.fields().get("price"));
    }

    /** The price before the shop's sale ({@code oldprice} / {@code price_old}), or null. */
    private static Integer oldPriceUah(Offer offer, Map<String, String> currencies) {
        if (!isHryvnia(offer, currencies)) {
            return null;
        }
        String old = offer.fields().get("oldprice") != null ? offer.fields().get("oldprice")
            : offer.fields().get("price_old");
        return old == null ? null : ImportText.priceUah(old);
    }

    /** {@code available="false"} or a stock of 0 → sold out; nothing said → in stock. */
    private static boolean isAvailable(Offer offer) {
        if ("false".equalsIgnoreCase(String.valueOf(offer.availableAttr()).strip())) {
            return false;
        }
        Integer quantity = quantity(offer);
        return quantity == null || quantity > 0;
    }

    /** {@code stock_quantity} / {@code quantity_in_stock}, when it is a whole number. */
    private static Integer quantity(Offer offer) {
        String raw = firstNonBlank(offer.fields().get("stock_quantity"), offer.fields().get("quantity_in_stock"));
        if (raw == null) {
            return null;
        }
        try {
            return Math.max(0, Integer.parseInt(raw.strip()));
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /** The value of the first {@code <param>} whose name contains one of the words (any case). */
    private static String param(Offer offer, String... words) {
        for (Map.Entry<String, String> param : offer.params()) {
            String name = param.getKey().toLowerCase(Locale.ROOT);
            for (String word : words) {
                if (name.contains(word)) {
                    return ImportText.clean(param.getValue());
                }
            }
        }
        return null;
    }

    private static String firstNonBlank(String... values) {
        for (String value : values) {
            if (value != null && !value.isBlank()) {
                return value;
            }
        }
        return null;
    }
}
