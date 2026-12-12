package ua.fulla.feed;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;
import ua.fulla.products.ProductGender;

/**
 * «Для тебе» on /favorites: rows of recommendations like «Бо тобі сподобались …». Pure rules
 * (RecommendationsTest); RecommendationsService reads the buyer's likes, purchases and swipes
 * and the Published cards. All numbers are here.
 *
 * <ul>
 *   <li><b>LIKED</b> (at most {@value #MAX_LIKED_ROWS}, the freshest groups first): likes grouped
 *       by category; a group of ≥ {@value #LIKED_GROUP_MIN}. Candidates: the same category, a
 *       price within ±50% of the group's average. Order: the brands the group liked first, then
 *       a colour close to a liked one (ColorFamily with its shades), then the rest.</li>
 *   <li><b>BOUGHT</b>: the last thing bought; its row is «Доповни образ» (CompleteTheLook.pick).</li>
 *   <li><b>BRAND</b>: the brand liked most often (≥ {@value #BRAND_MIN_LIKES} likes): its newest
 *       cards (published_at) first.</li>
 *   <li>Everywhere: Published and in stock only; never a liked, bought or swiped card, nor one
 *       already in an earlier row; at most {@value #PER_BRAND} cards of a brand (BRAND: of course
 *       not), one card per model; women's things get women's and unisex ones, men's the same
 *       (CompleteTheLook.sectionOf / sameSection). A row has {@value #MIN_ITEMS}–{@value #MAX_ITEMS}
 *       cards or is left out; at most {@value #MAX_ROWS} rows.</li>
 *   <li>The order inside a group is fixed per buyer and card (a hash of both IDs), so a row
 *       never jumps when the page is opened again.</li>
 * </ul>
 */
final class Recommendations {

    static final int MAX_ROWS = 4;
    static final int MIN_ITEMS = 5;
    static final int MAX_ITEMS = 10;
    static final int PER_BRAND = 2;
    static final int MAX_LIKED_ROWS = 2;
    static final int LIKED_GROUP_MIN = 2;
    static final int BRAND_MIN_LIKES = 3;
    /** ±50% of the group's average price. */
    static final double PRICE_SPREAD = 0.5;

    enum Kind { LIKED, BOUGHT, BRAND }

    /** What the rules read of a Published card. */
    record Card(CompleteTheLook.Item item, String brandName, ProductGender gender, Instant publishedAt) {

        UUID id() {
            return item.id();
        }

        String category() {
            return item.category();
        }

        String family() {
            return CompleteTheLook.family(item);
        }

        boolean inStock() {
            return item.sizes().isEmpty() || item.sizes().stream().anyMatch(FeedCard.Size::available);
        }
    }

    /**
     * The buyer: {@code seed} (the buyer's ID, a fixed word for a guest), the liked cards oldest
     * first, the bought ones newest first, the IDs never to show ({@code excluded}: liked,
     * bought, swiped), the Published cards and the section asked for (null = none).
     */
    record Input(String seed, List<Card> liked, List<Card> bought, Set<UUID> excluded, List<Card> catalogue,
            ProductGender requested) {}

    /**
     * One row: its source card (LIKED, BOUGHT) or brand (BRAND), the filters of «Усі →»
     * (catalogue keys: a category, a brand key, a colour family; null = none) and its cards.
     */
    record Row(Kind kind, Card source, String brandName, String category, String brandKey, String color,
            List<UUID> items) {}

    private Recommendations() {}

    static List<Row> rows(Input input) {
        Set<UUID> used = new HashSet<>(input.excluded());
        input.liked().forEach(card -> used.add(card.id()));
        input.bought().forEach(card -> used.add(card.id()));
        List<Card> available = input.catalogue().stream().filter(Card::inStock).toList();
        List<Row> rows = new ArrayList<>();
        for (Row row : likedRows(input, available, used)) {
            add(rows, used, row);
        }
        add(rows, used, boughtRow(input, available, used));
        add(rows, used, brandRow(input, available, used));
        return rows.size() > MAX_ROWS ? rows.subList(0, MAX_ROWS) : rows;
    }

    private static void add(List<Row> rows, Set<UUID> used, Row row) {
        if (row != null && rows.size() < MAX_ROWS) {
            rows.add(row);
            used.addAll(row.items());
        }
    }

    /** The groups of likes by category, the freshest (latest like) first; only those of ≥ 2. */
    static List<List<Card>> likedGroups(List<Card> liked) {
        Map<String, List<Card>> byCategory = new LinkedHashMap<>();
        Map<String, Integer> latest = new HashMap<>();
        for (int i = 0; i < liked.size(); i++) {
            Card card = liked.get(i);
            byCategory.computeIfAbsent(card.category(), key -> new ArrayList<>()).add(card);
            latest.put(card.category(), i);
        }
        return byCategory.entrySet().stream()
            .filter(entry -> entry.getValue().size() >= LIKED_GROUP_MIN)
            .sorted(Comparator.comparingInt((Map.Entry<String, List<Card>> e) -> latest.get(e.getKey())).reversed())
            .map(Map.Entry::getValue)
            .toList();
    }

    private static List<Row> likedRows(Input input, List<Card> available, Set<UUID> used) {
        List<Row> rows = new ArrayList<>();
        Set<UUID> taken = new HashSet<>(used);
        for (List<Card> group : likedGroups(input.liked())) {
            if (rows.size() == MAX_LIKED_ROWS) {
                break;
            }
            Card source = group.getLast();
            double average = group.stream().mapToInt(card -> card.item().priceUah()).average().orElse(0);
            Set<String> brands = new HashSet<>();
            Set<String> families = new LinkedHashSet<>();
            for (Card card : group) {
                brands.add(brandKey(card));
                if (card.family() != null) {
                    families.add(card.family());
                }
            }
            Set<String> close = ColorFamily.expand(families);
            Predicate<Card> fits = card -> card.category().equals(source.category())
                && Math.abs(card.item().priceUah() - average) <= average * PRICE_SPREAD;
            Comparator<Card> order = Comparator.comparingInt((Card card) ->
                    brands.contains(brandKey(card)) ? 0 : close.contains(card.family()) ? 1 : 2)
                .thenComparing(card -> orderKey(input.seed(), card.id()));
            List<UUID> items = pick(section(source, input.requested()), available, taken, fits, order, PER_BRAND);
            if (items.size() >= MIN_ITEMS) {
                rows.add(new Row(Kind.LIKED, source, source.brandName(), source.category(), null, source.family(),
                    items));
                taken.addAll(items);
            }
        }
        return rows;
    }

    private static Row boughtRow(Input input, List<Card> available, Set<UUID> used) {
        if (input.bought().isEmpty()) {
            return null;
        }
        Card source = input.bought().getFirst();
        ProductGender section = section(source, input.requested());
        List<CompleteTheLook.Item> candidates = CompleteTheLook.sameSection(section, available.stream()
            .filter(card -> !used.contains(card.id()) && inSection(card, section))
            .map(Card::item)
            .toList());
        List<UUID> items = CompleteTheLook.pick(source.item(), candidates);
        if (items.size() < MIN_ITEMS) {
            return null;
        }
        String category = available.stream().filter(card -> card.id().equals(items.getFirst()))
            .map(Card::category).findFirst().orElse(null);
        return new Row(Kind.BOUGHT, source, source.brandName(), category, null, null, items);
    }

    /** The brand liked at least 3 times (most often; a tie: the one liked last). */
    static String favouriteBrand(List<Card> liked) {
        Map<String, Integer> counts = new HashMap<>();
        Map<String, Integer> latest = new HashMap<>();
        for (int i = 0; i < liked.size(); i++) {
            String key = BrandKey.of(liked.get(i).brandName());
            counts.merge(key, 1, Integer::sum);
            latest.put(key, i);
        }
        return counts.entrySet().stream()
            .filter(entry -> entry.getValue() >= BRAND_MIN_LIKES)
            .max(Comparator.comparingInt((Map.Entry<String, Integer> e) -> e.getValue())
                .thenComparingInt(e -> latest.get(e.getKey())))
            .map(Map.Entry::getKey)
            .orElse(null);
    }

    private static Row brandRow(Input input, List<Card> available, Set<UUID> used) {
        String brand = favouriteBrand(input.liked());
        if (brand == null) {
            return null;
        }
        List<Card> ofBrand = input.liked().stream().filter(card -> BrandKey.of(card.brandName()).equals(brand))
            .toList();
        Card last = ofBrand.getLast();
        ProductGender section = input.requested() != null ? input.requested() : majority(ofBrand);
        Comparator<Card> newest = Comparator.comparing((Card card) ->
                card.publishedAt() == null ? Instant.EPOCH : card.publishedAt()).reversed()
            .thenComparing(card -> orderKey(input.seed(), card.id()));
        List<UUID> items = pick(section, available, used, card -> BrandKey.of(card.brandName()).equals(brand),
            newest, Integer.MAX_VALUE);
        if (items.size() < MIN_ITEMS) {
            return null;
        }
        return new Row(Kind.BRAND, null, last.brandName(), null, brand, null, items);
    }

    /** WOMEN or MEN when most of these cards are of it; else null (any). */
    private static ProductGender majority(List<Card> cards) {
        long women = cards.stream().filter(card -> genderOf(card) == ProductGender.WOMEN).count();
        long men = cards.stream().filter(card -> genderOf(card) == ProductGender.MEN).count();
        return women > men ? ProductGender.WOMEN : men > women ? ProductGender.MEN : null;
    }

    private static ProductGender genderOf(Card card) {
        return CompleteTheLook.sectionOf(card.gender(), card.item().name(), null);
    }

    /** The section a source card's row looks in (CompleteTheLook.sectionOf). */
    private static ProductGender section(Card source, ProductGender requested) {
        return CompleteTheLook.sectionOf(source.gender(), source.item().name(), requested);
    }

    /** WOMEN: women's and unisex cards (not named men's), MEN the same; null: any. */
    static boolean inSection(Card card, ProductGender section) {
        if (section != ProductGender.WOMEN && section != ProductGender.MEN) {
            return true;
        }
        if (card.gender() != section && card.gender() != ProductGender.UNISEX) {
            return false;
        }
        ProductGender byName = CompleteTheLook.genderByName(card.item().name());
        return byName == null || byName == section;
    }

    /** Up to 10 cards: in the section, fitting, not used, in this order, ≤ perBrand a brand, one a model. */
    private static List<UUID> pick(ProductGender section, List<Card> available, Set<UUID> used, Predicate<Card> fits,
            Comparator<Card> order, int perBrand) {
        List<Card> fitting = available.stream()
            .filter(card -> !used.contains(card.id()) && inSection(card, section) && fits.test(card))
            .sorted(order)
            .toList();
        List<UUID> picked = new ArrayList<>();
        Map<String, Integer> brands = new HashMap<>();
        Set<String> models = new HashSet<>();
        for (Card card : fitting) {
            if (picked.size() == MAX_ITEMS) {
                break;
            }
            String brand = brandKey(card);
            String model = card.item().modelKey();
            if (brands.getOrDefault(brand, 0) >= perBrand || (model != null && models.contains(model))) {
                continue;
            }
            picked.add(card.id());
            brands.merge(brand, 1, Integer::sum);
            if (model != null) {
                models.add(model);
            }
        }
        return picked;
    }

    /** The brand (or a marketplace's collection) a card counts for in «2 a brand». */
    private static String brandKey(Card card) {
        String key = card.item().brandKey() != null ? card.item().brandKey() : card.brandName();
        return key == null ? "" : key.toLowerCase(Locale.ROOT);
    }

    /** The same for the same buyer and card on every request; different pairs are well mixed. */
    static String orderKey(String seed, UUID card) {
        return UUID.nameUUIDFromBytes((seed + "|" + card).getBytes(StandardCharsets.UTF_8)).toString();
    }
}
