package ua.fulla.feed;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import ua.fulla.products.ProductGender;
import ua.fulla.tryon.GarmentType;

/**
 * «Доповни образ» in the try-on window: up to {@link #LIMIT} Published, in-stock cards that go
 * with the one being tried on. Pure rules (CompleteTheLookTest); FeedService reads the cards.
 *
 * <ul>
 *   <li><b>Type</b> by the try-on's map of FULLA categories (GarmentType): a bottom gets tops, a
 *       top gets bottoms, a dress or jumpsuit gets a layer over it (a jacket, outerwear, a
 *       cardigan). Suits, homewear and «other» get nothing.</li>
 *   <li><b>Section</b>: a women's card gets women's and unisex cards, a men's one men's and
 *       unisex; a unisex card takes the section its name says («жіноч…» / «чоловіч…»), else
 *       the section the buyer is in; only with neither it gets any (FeedRepository). A unisex
 *       candidate whose name says the other gender («Штани чоловічі» under a women's top) is
 *       left out ({@link #sameSection}).</li>
 *   <li><b>Colour</b> (ColorFamily of the first colour): neutral colours ({@link #NEUTRAL}) go
 *       with everything; a bright card gets only neutral ones; a neutral one (or one of unknown
 *       colour) gets neutral ones and at most {@link #ACCENTS} accent ones. A card without a known
 *       colour counts as an accent.</li>
 *   <li><b>Priority</b>: the same brand (or marketplace collection) first, then a price within
 *       ±50%, then the rest; inside each group a fixed order per tried-on card (a hash of both
 *       IDs), so the row never jumps when the window is opened again.</li>
 *   <li><b>Variety</b>: at most {@link #PER_BRAND} cards of one brand, one colour per model, never
 *       a colour of the tried-on card's own model.</li>
 * </ul>
 */
final class CompleteTheLook {

    static final int LIMIT = 6;
    static final int PER_BRAND = 2;
    static final int ACCENTS = 2;

    /** Neutral colour families (ColorFamily keys): black, white, milky, beige, gray, navy, brown. */
    static final Set<String> NEUTRAL = Set.of("black", "white", "milky", "cream", "beige", "sand", "gray", "navy",
        "brown");

    private static final List<String> UPPER = List.of("tops", "shirts", "knitwear", "jackets", "outerwear");
    private static final List<String> LOWER = List.of("trousers", "skirts", "shorts");
    /** Over a dress: a jacket, a trench (outerwear) or a cardigan (knitwear named so). */
    private static final List<String> OVER_A_DRESS = List.of("jackets", "outerwear", "knitwear");

    /** What the rules read of a card. {@code brandKey}: the collection of a marketplace, else the brand. */
    record Item(UUID id, String name, String category, int priceUah, String brandKey, String modelKey,
            List<FeedCard.Color> colors, List<FeedCard.Size> sizes) {

        static Item of(FeedCard card) {
            return new Item(card.id(), card.name(), card.category(), card.priceUah(),
                card.collectionName() != null ? card.collectionName() : card.brandName(), card.modelKey(),
                card.colors() == null ? List.of() : card.colors(), card.sizes() == null ? List.of() : card.sizes());
        }
    }

    private CompleteTheLook() {}

    /** The categories that go with a card of this category; empty: nothing goes with it. */
    static List<String> categoriesFor(String category) {
        Optional<GarmentType> type = GarmentType.ofCategory(category);
        if (type.isEmpty()) {
            return List.of();
        }
        return switch (type.get()) {
            case LOWER -> UPPER;
            case UPPER -> LOWER;
            case FULL -> OVER_A_DRESS;
        };
    }

    /**
     * The section «Доповни образ» looks in: the card's own WOMEN / MEN; for a unisex card the
     * gender its name says, else {@code requested} (the buyer's section); null = any.
     */
    static ProductGender sectionOf(ProductGender gender, String name, ProductGender requested) {
        if (gender == ProductGender.WOMEN || gender == ProductGender.MEN) {
            return gender;
        }
        ProductGender byName = genderByName(name);
        return byName != null ? byName : requested;
    }

    /** The candidates without those whose name says the other gender than {@code section}. */
    static List<Item> sameSection(ProductGender section, List<Item> candidates) {
        if (section != ProductGender.WOMEN && section != ProductGender.MEN) {
            return candidates;
        }
        return candidates.stream().filter(item -> {
            ProductGender byName = genderByName(item.name());
            return byName == null || byName == section;
        }).toList();
    }

    /** «Жіноча сукня» → WOMEN, «Штани чоловічі» → MEN; neither (or both) → null. */
    static ProductGender genderByName(String name) {
        if (name == null) {
            return null;
        }
        String lower = name.toLowerCase(Locale.ROOT);
        boolean women = lower.contains("жіноч") || lower.contains("women") || lower.contains("woman");
        boolean men = lower.contains("чоловіч") || lower.matches("(?s).*\\bmen('s)?\\b.*")
            || lower.matches("(?s).*\\bman\\b.*");
        if (women == men) {
            return null;
        }
        return women ? ProductGender.WOMEN : ProductGender.MEN;
    }

    /** The colour family of the card's first colour, or null when it has none the dictionary knows. */
    static String family(Item item) {
        return item.colors().isEmpty() ? null : ColorFamily.of(item.colors().getFirst().name());
    }

    static boolean isNeutral(String family) {
        return family != null && NEUTRAL.contains(family);
    }

    /** The cards to show for {@code base}, best first, at most {@link #LIMIT}. */
    static List<UUID> pick(Item base, List<Item> candidates) {
        List<String> categories = categoriesFor(base.category());
        if (categories.isEmpty()) {
            return List.of();
        }
        String baseFamily = family(base);
        // An unknown colour is treated as neutral: it gets the widest choice the rules allow.
        boolean baseBright = baseFamily != null && !isNeutral(baseFamily);
        List<Item> fitting = new ArrayList<>();
        for (Item item : candidates) {
            if (item.id().equals(base.id()) || !categories.contains(item.category()) || !inStock(item)
                    || (base.modelKey() != null && base.modelKey().equals(item.modelKey()))
                    // Over a dress only a cardigan of the knitwear, never a sweater.
                    || (categories == OVER_A_DRESS && "knitwear".equals(item.category()) && !isCardigan(item.name()))
                    || (baseBright && !isNeutral(family(item)))) {
                continue;
            }
            fitting.add(item);
        }
        fitting.sort(Comparator.comparingInt((Item item) -> tier(base, item))
            .thenComparing(item -> orderKey(base.id(), item.id())));
        List<UUID> picked = new ArrayList<>();
        Map<String, Integer> perBrand = new HashMap<>();
        Set<String> models = new HashSet<>();
        int accents = 0;
        for (Item item : fitting) {
            if (picked.size() == LIMIT) {
                break;
            }
            String brand = item.brandKey() == null ? "" : item.brandKey().toLowerCase(Locale.ROOT);
            boolean accent = !isNeutral(family(item));
            if (perBrand.getOrDefault(brand, 0) >= PER_BRAND
                    || (item.modelKey() != null && models.contains(item.modelKey()))
                    || (accent && accents >= ACCENTS)) {
                continue;
            }
            picked.add(item.id());
            perBrand.merge(brand, 1, Integer::sum);
            if (item.modelKey() != null) {
                models.add(item.modelKey());
            }
            if (accent) {
                accents++;
            }
        }
        return picked;
    }

    /** 0: the same brand or collection; 1: a price within ±50%; 2: the rest. */
    static int tier(Item base, Item item) {
        if (base.brandKey() != null && base.brandKey().equalsIgnoreCase(item.brandKey())) {
            return 0;
        }
        return Math.abs(item.priceUah() - base.priceUah()) * 2 <= base.priceUah() ? 1 : 2;
    }

    private static boolean inStock(Item item) {
        return item.sizes().isEmpty() || item.sizes().stream().anyMatch(FeedCard.Size::available);
    }

    private static boolean isCardigan(String name) {
        String lower = name == null ? "" : name.toLowerCase(Locale.ROOT);
        return lower.contains("кардиган") || lower.contains("cardigan");
    }

    /** The same for the same pair on every request; different pairs are well mixed. */
    private static String orderKey(UUID base, UUID item) {
        return UUID.nameUUIDFromBytes((base + "|" + item).getBytes(StandardCharsets.UTF_8)).toString();
    }
}
