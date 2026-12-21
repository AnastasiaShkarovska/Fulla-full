package ua.fulla.feed;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;
import ua.fulla.common.SearchSynonyms;
import ua.fulla.common.SearchText;
import ua.fulla.feed.SearchRepository.BrandRow;
import ua.fulla.feed.SearchRepository.Hit;
import ua.fulla.products.ProductColor;
import ua.fulla.common.NewArrivals;
import ua.fulla.products.ProductGender;
import ua.fulla.products.ProductSize;

/**
 * The product search (ADR-0025, api.md §2.2 «Search»): {@code GET /api/search} and its
 * suggestions. The database finds and ranks the matching Published cards; here the query is
 * understood (brands and collections, synonyms, transliteration) and the matches are filtered,
 * counted for the filter panel, sorted and cut into pages.
 */
@Service
class SearchService {

    static final int MIN_QUERY = 2;
    static final int MAX_QUERY = 100;
    /** Cards per page of the results: 36 by default, at most 60. */
    static final int DEFAULT_PAGE_SIZE = 36;
    static final int MAX_PAGE_SIZE = 60;
    /** Far past any real page (at most 5 000 matches are ranked): a guard against nonsense. */
    static final int MAX_PAGE = 10_000;
    /** A brand word run this similar to a brand name (Latin skeletons) is that brand. */
    static final double BRAND_SIMILARITY = 0.5;

    /**
     * {@code FIRST_PUBLISHED} has no URL value: it is the order of {@code new=true} (ADR-0036) when
     * no other order is chosen — the newest first publications first.
     */
    enum Sort { RELEVANCE, PRICE_ASC, PRICE_DESC, NEWEST, RANDOM, DISCOUNT, FIRST_PUBLISHED }

    /** {@code seed} of {@code sort=random}: an unsigned 32-bit integer (the client's random number). */
    static final long MAX_SEED = 0xFFFF_FFFFL;

    /**
     * The filters of the catalogue (same keys as its URL); {@code colors} are keys of
     * {@link ColorFamily}; empty = no filter.
     */
    record Filters(Set<String> categories, Set<String> brands, Set<String> sizes, Set<String> colors,
            Integer minPrice, Integer maxPrice,
            /** {@code sale=1}: only cards whose brand sale is on («Зі знижкою», /sales). */
            boolean sale,
            /**
             * {@code new=true} «Новинки» (ADR-0036): only cards first published within the last 14
             * days — 30 while fewer than 12 pass the other filters (NewArrivals).
             */
            boolean newOnly,
            /**
             * {@code season=winter&season=summer}: cards of one of these seasons (OR); a card that
             * fits no season is all-season and always passes (SeasonClothes). Empty = no filter.
             */
            Set<Season> seasons) {

        Filters(Set<String> categories, Set<String> brands, Set<String> sizes, Set<String> colors, Integer minPrice,
                Integer maxPrice, boolean sale, boolean newOnly) {
            this(categories, brands, sizes, colors, minPrice, maxPrice, sale, newOnly, Set.of());
        }

        Filters(Set<String> categories, Set<String> brands, Set<String> sizes, Set<String> colors, Integer minPrice,
                Integer maxPrice) {
            this(categories, brands, sizes, colors, minPrice, maxPrice, false, false);
        }

        Filters(Set<String> categories, Set<String> brands, Set<String> sizes, Set<String> colors, Integer minPrice,
                Integer maxPrice, boolean sale) {
            this(categories, brands, sizes, colors, minPrice, maxPrice, sale, false);
        }

        static Filters none() {
            return new Filters(Set.of(), Set.of(), Set.of(), Set.of(), null, null);
        }
    }

    record BrandFacet(String key, String label, int count) {}

    record CategoryFacet(String key, int count) {}

    record SizeFacet(String key, int count) {}

    /** A colour of {@link ColorFamily#KEYS}; a base colour counts the cards of its shades too. */
    record ColorFacet(String key, int count) {}

    record PriceFacet(int min, int max) {}

    /** A season (WINTER…); an all-season card counts in every season. */
    record SeasonFacet(Season key, int count) {}

    /**
     * What the filter panel offers for this query: over every match, before the filters — the
     * colours and the seasons over the matches that pass the OTHER filters (all but their own).
     */
    record Facets(List<BrandFacet> brands, List<CategoryFacet> categories, List<SizeFacet> sizes,
            List<ColorFacet> colors, List<SeasonFacet> seasons, PriceFacet price) {

        Facets(List<BrandFacet> brands, List<CategoryFacet> categories, List<SizeFacet> sizes,
                List<ColorFacet> colors, PriceFacet price) {
            this(brands, categories, sizes, colors, List.of(), price);
        }
    }

    /**
     * One numbered page of the results: {@code page} from 1, {@code totalItems} = the matches that
     * pass the filters, {@code totalPages} = ceil(totalItems / pageSize) (0 when nothing matches).
     * A page past the last one has no items.
     */
    record SearchPage(List<FeedCard> items, int page, int pageSize, int totalItems, int totalPages,
            Facets facets,
            /**
             * With {@code new=true} only (ADR-0036): the window the results cover, 14 or 30 days
             * («за останні 14 днів» / «за останній місяць»); left out of the JSON otherwise.
             */
            @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
            Integer newWindowDays) {}

    record BrandSuggestion(String key, String name, String collection, int productCount) {}

    /**
     * {@code GET /api/search/suggest}: {@code queries} = up to 5 completions of the typed text taken
     * from the names of the best matches (lower case, «бежевий тренч»); {@code total} = all matches,
     * for «Усі N результатів».
     */
    record Suggestions(List<String> queries, List<BrandSuggestion> brands, List<CategoryFacet> categories,
            List<FeedCard> products, int total) {}

    /** Completions in {@link Suggestions}: at most this many, each at most this many words. */
    static final int MAX_QUERY_SUGGESTIONS = 5;
    private static final int COMPLETION_WORDS = 3;

    private final SearchRepository repository;
    private final FeedRepository cards;

    SearchService(SearchRepository repository, FeedRepository cards) {
        this.repository = repository;
        this.cards = cards;
    }

    /**
     * {@code sort=random} (the default view of /search, like the catalogue): a random order fixed
     * by {@code seed} — the same seed always gives the same order, so ?page= neither repeats nor
     * skips a card; a new seed (a new page load) gives a new order. The seed is required with
     * {@code random} and ignored with the other orders.
     */
    @Transactional(readOnly = true)
    SearchPage search(String q, Filters filters, String sort, String seed, Integer page, Integer pageSize) {
        return search(q, filters, sort, seed, page, pageSize, null);
    }

    /**
     * Like {@link #search(String, Filters, String, String, Integer, Integer)} inside one section:
     * {@code gender} «women» / «men» matches only that gender's cards (no unisex, as in the feed's
     * sections), so the facets count only them too; null or empty = every card, anything else 400.
     */
    @Transactional(readOnly = true)
    SearchPage search(String q, Filters filters, String sort, String seed, Integer page, Integer pageSize,
            String gender) {
        ProductGender section = FeedService.section(gender);
        int size = pageSize == null ? DEFAULT_PAGE_SIZE : pageSize;
        if (size < 1 || size > MAX_PAGE_SIZE) {
            throw invalid("pageSize", "pageSize must be 1…" + MAX_PAGE_SIZE);
        }
        int number = page == null ? 1 : page;
        if (number < 1 || number > MAX_PAGE) {
            throw invalid("page", "page must be 1…" + MAX_PAGE);
        }
        // «Новинки» (new=true): the newest first publications first, unless another order is chosen.
        Sort order = filters.newOnly() && (sort == null || sort.isEmpty() || "newest".equals(sort))
            ? Sort.FIRST_PUBLISHED : parseSort(sort);
        long shuffleSeed = order == Sort.RANDOM ? parseSeed(seed) : 0;
        long offset = (long) (number - 1) * size;
        // «Акції» (/sales = /search?sale=1&sort=discount): without a query, every card on sale.
        boolean noQuery = q == null || q.isBlank();
        String sectionKey = section == null ? "" : section.key();
        // «Новинки» (new=true) without a query: every card first published in the widest window.
        Matches matches = noQuery && filters.newOnly()
            ? new Matches(repository.firstPublishedWithin(sectionKey, NewArrivals.EXTENDED_DAYS), List.of(), Set.of())
            : noQuery && filters.sale()
                ? new Matches(repository.onSale(sectionKey), List.of(), Set.of())
                : match(q, section);
        List<Hit> hits = matches.hits();
        Integer newWindowDays = null;
        if (filters.newOnly()) {
            // ADR-0036: 14 days, or 30 while fewer than 12 cards pass the filters in 14.
            Instant now = Instant.now();
            long fresh = hits.stream().filter(passes(filters))
                .filter(hit -> NewArrivals.within(hit.firstPublishedAt(), now, NewArrivals.NEW_ARRIVAL_DAYS)).count();
            int days = NewArrivals.windowDays(fresh);
            newWindowDays = days;
            hits = hits.stream().filter(hit -> NewArrivals.within(hit.firstPublishedAt(), now, days)).toList();
        }
        List<Hit> passing = hits.stream().filter(passes(filters)).toList();
        List<Hit> sorted = new ArrayList<>(passing);
        Comparator<Hit> within = order == Sort.RANDOM ? randomOrder(shuffleSeed) : comparator(order);
        // A colour in the query: the cards of that main colour first, the uncertain ones after,
        // each group in the chosen order (or shuffled).
        sorted.sort(Comparator.<Hit, Boolean>comparing(hit -> matches.uncertain().contains(hit.id()))
            .thenComparing(within));
        List<UUID> pageIds = sorted.stream().skip(offset).limit(size).map(Hit::id).toList();
        int totalPages = (sorted.size() + size - 1) / size;
        return new SearchPage(cards.publishedByIds(pageIds), number, size, sorted.size(), totalPages,
            facets(hits, filters), newWindowDays);
    }

    /** {@code GET /api/sales/summary}: how many Published cards are on sale now. */
    record SalesSummary(int count) {}

    @Transactional(readOnly = true)
    SalesSummary salesSummary() {
        return new SalesSummary(repository.countOnSale());
    }

    @Transactional(readOnly = true)
    Suggestions suggest(String q) {
        Matches matches = match(q, null);
        List<BrandSuggestion> brands = matches.brands().stream().limit(3).map(SearchService::suggestion).toList();
        Map<String, Integer> byCategory = new LinkedHashMap<>();
        for (Hit hit : matches.hits()) {
            if (!"other".equals(hit.category())) {
                byCategory.merge(hit.category(), 1, Integer::sum);
            }
        }
        List<CategoryFacet> categories = byCategory.entrySet().stream()
            .sorted(Map.Entry.<String, Integer>comparingByValue().reversed())
            .limit(3).map(e -> new CategoryFacet(e.getKey(), e.getValue())).toList();
        List<UUID> top = matches.hits().stream().limit(3).map(Hit::id).toList();
        List<String> queries = completions(q, matches.hits().stream().map(Hit::name).toList());
        return new Suggestions(queries, brands, categories, cards.publishedByIds(top), matches.hits().size());
    }

    /**
     * Completions of the typed text from product names, best match first: in each name the words
     * from the one the query starts in, the query's words plus one or two more, lower case
     * («беж» + «Тренч бежевий подовжений» → «бежевий подовжений»). Names where the typed words do
     * not appear in a row are skipped; each completion once.
     */
    static List<String> completions(String raw, List<String> names) {
        List<String> typed = SearchText.words(raw);
        if (typed.isEmpty()) {
            return List.of();
        }
        Set<String> result = new LinkedHashSet<>();
        for (String name : names) {
            if (name == null) {
                continue;
            }
            String[] shown = name.strip().toLowerCase(Locale.forLanguageTag("uk")).split("\\s+");
            for (int start = 0; start < shown.length; start++) {
                if (!startsRun(shown, start, typed)) {
                    continue;
                }
                int end = Math.min(shown.length, start + Math.max(typed.size() + 1, COMPLETION_WORDS - 1));
                String completion = String.join(" ", Arrays.asList(shown).subList(start, end))
                    .replaceAll("[\\p{Punct}«»“”]+$", "");
                if (!completion.isBlank()) {
                    result.add(completion);
                }
                break;
            }
            if (result.size() == MAX_QUERY_SUGGESTIONS) {
                break;
            }
        }
        return List.copyOf(result);
    }

    /** The typed words, in order, at {@code start}: all but the last whole, the last as a prefix. */
    private static boolean startsRun(String[] shown, int start, List<String> typed) {
        if (start + typed.size() > shown.length) {
            return false;
        }
        for (int i = 0; i < typed.size(); i++) {
            String word = SearchText.normalize(shown[start + i]);
            String want = typed.get(i);
            boolean last = i == typed.size() - 1;
            if (last ? !word.startsWith(want) : !word.equals(want)) {
                return false;
            }
        }
        return true;
    }

    // ---------- the query ----------

    private record ScoredBrand(BrandRow row, double score) {}

    /**
     * {@code hits}: best first, and when the query names a colour, the cards where it is the main
     * colour first, then {@code uncertain} (the main colour can't be told); the rest dropped.
     */
    private record Matches(List<Hit> hits, List<ScoredBrand> brands, Set<UUID> uncertain) {}

    private Matches match(String raw, ProductGender section) {
        if (raw == null || raw.isBlank()) {
            throw invalid("q", "q is required");
        }
        if (raw.length() > MAX_QUERY) {
            throw invalid("q", "q is longer than " + MAX_QUERY + " characters");
        }
        List<String> words = SearchText.words(raw);
        if (String.join("", words).length() < MIN_QUERY) {
            throw invalid("q", "q needs at least " + MIN_QUERY + " letters or digits");
        }
        // Brands and collections named by a run of the query's words (any script).
        List<ScoredBrand> brands = new ArrayList<>();
        Set<Integer> brandWords = new HashSet<>();
        for (BrandRow row : repository.brands()) {
            String brand = SearchText.skeleton(SearchText.normalize(row.name()));
            if (brand.isEmpty()) {
                continue;
            }
            double best = 0;
            Set<Integer> used = Set.of();
            for (int from = 0; from < words.size(); from++) {
                for (int to = from + 1; to <= Math.min(words.size(), from + 4); to++) {
                    String span = SearchText.skeleton(String.join(" ", words.subList(from, to)));
                    double score = brandScore(span, brand);
                    if (score > best) {
                        best = score;
                        Set<Integer> indices = new HashSet<>();
                        for (int i = from; i < to; i++) {
                            indices.add(i);
                        }
                        used = indices;
                    }
                }
            }
            if (best > 0) {
                brands.add(new ScoredBrand(row, best));
                brandWords.addAll(used);
            }
        }
        brands.sort(Comparator.comparingDouble(ScoredBrand::score).reversed()
            .thenComparing(b -> -b.row().productCount()));
        List<String> rest = new ArrayList<>();
        for (int i = 0; i < words.size(); i++) {
            if (!brandWords.contains(i)) {
                rest.add(words.get(i));
            }
        }
        SearchRepository.TextQuery text = new SearchRepository.TextQuery(tsquery(words), tsquery(rest),
            String.join(" ", words), String.join(" ", rest));
        List<Hit> hits = repository.match(text, ids(brands, BrandRow.Kind.ACCOUNT), ids(brands, BrandRow.Kind.SOURCE),
            ids(brands, BrandRow.Kind.MARKETPLACE), section == null ? "" : section.key());
        return byMainColor(hits, brands, ColorFamily.named(raw));
    }

    /** How a card stands to the colour of the query. */
    enum ColorMatch { MAIN, UNCERTAIN, NONE }

    /**
     * A query that names a colour («синій», «сині джинси», «темно-синій») finds the cards where
     * that colour is the MAIN one, not a card that only also comes in it («Футболка рожева» with a
     * blue variant is not «синій»). MAIN first, UNCERTAIN after, NONE left out; the order inside
     * each group is the sort's. A base colour includes its shades (синій finds темно-синій), a
     * shade only itself.
     */
    private static Matches byMainColor(List<Hit> hits, List<ScoredBrand> brands, List<String> queryColors) {
        if (queryColors.isEmpty()) {
            return new Matches(hits, brands, Set.of());
        }
        Set<String> wanted = ColorFamily.expand(new LinkedHashSet<>(queryColors));
        List<Hit> main = new ArrayList<>();
        List<Hit> uncertain = new ArrayList<>();
        for (Hit hit : hits) {
            switch (colorMatch(hit, wanted)) {
                case MAIN -> main.add(hit);
                case UNCERTAIN -> uncertain.add(hit);
                case NONE -> { }
            }
        }
        List<Hit> ordered = new ArrayList<>(main);
        ordered.addAll(uncertain);
        return new Matches(ordered, brands,
            uncertain.stream().map(Hit::id).collect(java.util.stream.Collectors.toUnmodifiableSet()));
    }

    /**
     * The main colour of a card: the colour its name says («Футболка рожева»); without one, the
     * first colour of the card (the one of its first photo). MAIN when the main colour is one of
     * {@code wanted}. A name with another colour is NONE. Without a colour in the name, a card
     * whose first colour is another but that also comes in a wanted one, or a card without known
     * colours, is UNCERTAIN; a card that does not come in a wanted colour at all is NONE.
     */
    static ColorMatch colorMatch(Hit hit, Set<String> wanted) {
        List<String> inName = ColorFamily.named(hit.name());
        if (!inName.isEmpty()) {
            return inName.stream().anyMatch(wanted::contains) ? ColorMatch.MAIN : ColorMatch.NONE;
        }
        List<String> own = hit.colors().stream().map(c -> ColorFamily.of(c.name())).toList();
        if (own.stream().allMatch(java.util.Objects::isNull)) {
            return ColorMatch.UNCERTAIN;
        }
        String first = own.get(0);
        if (first != null && wanted.contains(first)) {
            return ColorMatch.MAIN;
        }
        // Another first colour, but the card also comes in a wanted one; or the first colour is
        // a name the dictionary doesn't know: can't tell.
        if (own.stream().anyMatch(wanted::contains) || first == null) {
            return ColorMatch.UNCERTAIN;
        }
        return ColorMatch.NONE;
    }

    /**
     * 1 for the same skeleton; 0.9 when the query starts the brand (≥ 3 letters) or names one
     * of its words; the trigram similarity when it is at least {@link #BRAND_SIMILARITY}; else 0.
     */
    static double brandScore(String span, String brand) {
        if (span.length() < 2) {
            return 0;
        }
        if (span.equals(brand)) {
            return 1;
        }
        if (span.length() >= 3 && (brand.startsWith(span) || List.of(brand.split(" ")).contains(span))) {
            return 0.9;
        }
        double similarity = SearchText.similarity(span, brand);
        return similarity >= BRAND_SIMILARITY ? similarity : 0;
    }

    /**
     * Every word must match (AND); a word matches as itself, its synonyms and its Latin skeleton,
     * each as a prefix ({@code сукн:*} finds сукня, сукні, сукню). Only letters and digits reach
     * the text, so the user can't write tsquery operators.
     */
    static String tsquery(List<String> words) {
        List<String> groups = new ArrayList<>();
        for (String word : words) {
            Set<String> alternatives = new LinkedHashSet<>();
            for (String synonym : SearchSynonyms.expand(word)) {
                alternatives.addAll(SearchText.lexemes(List.of(synonym)));
                alternatives.addAll(SearchText.lexemes(List.of(SearchText.skeleton(synonym))));
            }
            alternatives.removeIf(String::isEmpty);
            if (!alternatives.isEmpty()) {
                groups.add(alternatives.stream().map(a -> a + ":*").reduce((a, b) -> a + " | " + b)
                    .map(g -> "(" + g + ")").orElseThrow());
            }
        }
        return String.join(" & ", groups);
    }

    private static List<UUID> ids(List<ScoredBrand> brands, BrandRow.Kind kind) {
        return brands.stream().filter(b -> b.row().kind() == kind).map(b -> b.row().id()).toList();
    }

    private static BrandSuggestion suggestion(ScoredBrand brand) {
        BrandRow row = brand.row();
        if (row.kind() == BrandRow.Kind.SOURCE && row.marketplaceName() != null
                && !row.marketplaceName().equals(row.name())) {
            // ADR-0020: a collection of a marketplace brand.
            return new BrandSuggestion(BrandKey.of(row.marketplaceName()), row.marketplaceName(), row.name(),
                row.productCount());
        }
        String name = row.kind() == BrandRow.Kind.SOURCE && row.marketplaceName() != null ? row.marketplaceName()
            : row.name();
        return new BrandSuggestion(BrandKey.of(name), name, null, row.productCount());
    }

    // ---------- filters, facets, order ----------

    static Predicate<Hit> passes(Filters f) {
        return hit -> (f.categories().isEmpty() || f.categories().contains(hit.category()))
            && (f.brands().isEmpty() || f.brands().contains(BrandKey.of(hit.brandName())))
            && (f.sizes().isEmpty() || inStockSizes(hit).stream().anyMatch(f.sizes()::contains))
            && (f.colors().isEmpty() || colorKeys(hit).stream().anyMatch(ColorFamily.expand(f.colors())::contains))
            && (f.minPrice() == null || hit.priceUah() >= f.minPrice())
            && (f.maxPrice() == null || hit.priceUah() <= f.maxPrice())
            && (!f.sale() || hit.discountPercent() > 0)
            && (f.seasons().isEmpty()
                || hit.seasons().stream().anyMatch(f.seasons()::contains));
    }

    /** The {@code ?season=} values as seasons, unknown ones dropped. */
    static Set<Season> seasons(List<String> values) {
        Set<Season> seasons = java.util.EnumSet.noneOf(Season.class);
        if (values != null) {
            for (String value : values) {
                Season season = SeasonClothes.ofParam(value);
                if (season != null) {
                    seasons.add(season);
                }
            }
        }
        return seasons;
    }

    static Set<String> inStockSizes(Hit hit) {
        Set<String> keys = new LinkedHashSet<>();
        for (ProductSize size : hit.sizes()) {
            boolean inStock = size.available() && (size.quantity() == null || size.quantity() != 0);
            String key = SizeKey.of(size.label());
            if (inStock && !key.isEmpty()) {
                keys.add(key);
            }
        }
        return keys;
    }

    /** The {@code ?color=} values as colour keys (names go through the dictionary), unknown ones dropped. */
    static Set<String> colors(List<String> values) {
        Set<String> keys = new LinkedHashSet<>();
        if (values != null) {
            for (String value : values) {
                String key = ColorFamily.ofParam(value);
                if (key != null) {
                    keys.add(key);
                }
            }
        }
        return keys;
    }

    /** The colours of a card as keys of the list, each once; unknown names dropped. */
    static Set<String> colorKeys(Hit hit) {
        Set<String> keys = new LinkedHashSet<>();
        for (ProductColor color : hit.colors()) {
            String key = ColorFamily.of(color.name());
            if (key != null) {
                keys.add(key);
            }
        }
        return keys;
    }

    /** Over every match; the colours over those that pass the other filters. */
    static Facets facets(List<Hit> hits, Filters filters) {
        Filters otherFilters = new Filters(filters.categories(), filters.brands(), filters.sizes(), Set.of(),
            filters.minPrice(), filters.maxPrice(), filters.sale(), filters.newOnly(), filters.seasons());
        Map<String, Integer> colorCounts = new HashMap<>();
        hits.stream().filter(passes(otherFilters)).forEach(hit -> {
            Set<String> own = colorKeys(hit);
            for (String key : ColorFamily.KEYS) {
                if (ColorFamily.matching(key).stream().anyMatch(own::contains)) {
                    colorCounts.merge(key, 1, Integer::sum);
                }
            }
        });
        List<ColorFacet> colorFacets = ColorFamily.KEYS.stream().filter(colorCounts::containsKey)
            .map(key -> new ColorFacet(key, colorCounts.get(key))).toList();
        // The seasons over the matches that pass every filter but the season.
        Filters seasonless = new Filters(filters.categories(), filters.brands(), filters.sizes(), filters.colors(),
            filters.minPrice(), filters.maxPrice(), filters.sale(), filters.newOnly(), Set.of());
        Map<Season, Integer> seasonCounts = new java.util.EnumMap<>(Season.class);
        hits.stream().filter(passes(seasonless)).forEach(hit -> hit.seasons()
            .forEach(season -> seasonCounts.merge(season, 1, Integer::sum)));
        List<SeasonFacet> seasonFacets = java.util.Arrays.stream(Season.values())
            .map(season -> new SeasonFacet(season, seasonCounts.getOrDefault(season, 0))).toList();
        Facets all = facets(hits);
        return new Facets(all.brands(), all.categories(), all.sizes(), colorFacets, seasonFacets, all.price());
    }

    static Facets facets(List<Hit> hits) {
        Map<String, Map<String, Integer>> brandSpellings = new LinkedHashMap<>();
        Map<String, Integer> brandCounts = new HashMap<>();
        Map<String, Integer> categories = new HashMap<>();
        Map<String, Integer> sizes = new HashMap<>();
        Integer min = null;
        Integer max = null;
        for (Hit hit : hits) {
            String key = BrandKey.of(hit.brandName());
            brandSpellings.computeIfAbsent(key, k -> new LinkedHashMap<>()).merge(hit.brandName(), 1, Integer::sum);
            brandCounts.merge(key, 1, Integer::sum);
            categories.merge(hit.category(), 1, Integer::sum);
            inStockSizes(hit).forEach(s -> sizes.merge(s, 1, Integer::sum));
            min = min == null ? hit.priceUah() : Math.min(min, hit.priceUah());
            max = max == null ? hit.priceUah() : Math.max(max, hit.priceUah());
        }
        Locale uk = Locale.forLanguageTag("uk");
        java.text.Collator collator = java.text.Collator.getInstance(uk);
        List<BrandFacet> brands = brandSpellings.entrySet().stream()
            .map(e -> new BrandFacet(e.getKey(),
                e.getValue().entrySet().stream().max(Map.Entry.comparingByValue()).orElseThrow().getKey(),
                brandCounts.get(e.getKey())))
            .sorted(Comparator.comparing(BrandFacet::label, collator)).toList();
        List<CategoryFacet> categoryFacets = categories.entrySet().stream()
            .map(e -> new CategoryFacet(e.getKey(), e.getValue())).sorted(Comparator.comparing(CategoryFacet::key)).toList();
        List<SizeFacet> sizeFacets = sizes.entrySet().stream().map(e -> new SizeFacet(e.getKey(), e.getValue()))
            .sorted(Comparator.comparing(SizeFacet::key)).toList();
        return new Facets(brands, categoryFacets, sizeFacets, List.of(), min == null ? null : new PriceFacet(min, max));
    }

    static Comparator<Hit> comparator(Sort sort) {
        Comparator<Hit> byId = Comparator.comparing(Hit::id);
        return switch (sort) {
            case RELEVANCE -> Comparator.comparingDouble(Hit::score).reversed().thenComparing(byId);
            case PRICE_ASC -> Comparator.comparingInt(Hit::priceUah).thenComparing(byId);
            case PRICE_DESC -> Comparator.comparingInt(Hit::priceUah).reversed().thenComparing(byId);
            case NEWEST -> Comparator.comparing(Hit::publishedAt, Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(byId);
            // «Найбільша знижка»: the biggest sale first, then the newest.
            case DISCOUNT -> Comparator.comparingInt(Hit::discountPercent).reversed()
                .thenComparing(Hit::publishedAt, Comparator.nullsLast(Comparator.reverseOrder())).thenComparing(byId);
            // ADR-0036 «Новинки»: the newest first publication first.
            case FIRST_PUBLISHED -> Comparator.comparing(Hit::firstPublishedAt,
                    Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(byId);
            case RANDOM -> throw new IllegalArgumentException("random needs a seed: randomOrder(seed)");
        };
    }

    /**
     * The random order of one seed: by md5(seed + ":" + id) — what {@code ORDER BY md5(seed || id)}
     * would give in SQL — then by ID. Stable for one seed, unrelated between seeds.
     */
    static Comparator<Hit> randomOrder(long seed) {
        Map<UUID, String> keys = new HashMap<>();
        return Comparator.<Hit, String>comparing(hit -> keys.computeIfAbsent(hit.id(), id -> md5(seed + ":" + id)))
            .thenComparing(Hit::id);
    }

    private static String md5(String text) {
        try {
            return HexFormat.of().formatHex(
                MessageDigest.getInstance("MD5").digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("MD5 is part of every JDK", e);
        }
    }

    /** {@code seed}: required with {@code sort=random}, a whole number 0…4294967295. */
    private static long parseSeed(String seed) {
        String message = "seed must be a whole number 0…" + MAX_SEED + " with sort=random";
        if (seed == null || !seed.matches("\\d{1,10}")) {
            throw invalid("seed", message);
        }
        long value = Long.parseLong(seed);
        if (value > MAX_SEED) {
            throw invalid("seed", message);
        }
        return value;
    }

    private static Sort parseSort(String sort) {
        if (sort == null || sort.isEmpty()) {
            return Sort.RELEVANCE;
        }
        return switch (sort) {
            case "relevance" -> Sort.RELEVANCE;
            case "price_asc" -> Sort.PRICE_ASC;
            case "price_desc" -> Sort.PRICE_DESC;
            case "newest" -> Sort.NEWEST;
            case "random" -> Sort.RANDOM;
            case "discount" -> Sort.DISCOUNT;
            default -> throw invalid("sort",
                "sort must be relevance, price_asc, price_desc, newest, random or discount");
        };
    }

    private static ApiException invalid(String field, String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, message,
            Map.of(field, ErrorCode.VALIDATION_FAILED));
    }

    static Set<String> set(Collection<String> values) {
        return values == null ? Set.of() : Set.copyOf(values);
    }
}
