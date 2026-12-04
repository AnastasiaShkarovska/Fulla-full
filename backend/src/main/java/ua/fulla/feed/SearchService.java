package ua.fulla.feed;

import java.util.ArrayList;
import java.util.Collection;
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

    enum Sort { RELEVANCE, PRICE_ASC, PRICE_DESC, NEWEST }

    /**
     * The filters of the catalogue (same keys as its URL); {@code colors} are keys of
     * {@link ColorFamily}; empty = no filter.
     */
    record Filters(Set<String> categories, Set<String> brands, Set<String> sizes, Set<String> colors,
            Integer minPrice, Integer maxPrice) {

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

    /**
     * What the filter panel offers for this query: over every match, before the filters — the
     * colours over the matches that pass the OTHER filters (all but the colour).
     */
    record Facets(List<BrandFacet> brands, List<CategoryFacet> categories, List<SizeFacet> sizes,
            List<ColorFacet> colors, PriceFacet price) {}

    /**
     * One numbered page of the results: {@code page} from 1, {@code totalItems} = the matches that
     * pass the filters, {@code totalPages} = ceil(totalItems / pageSize) (0 when nothing matches).
     * A page past the last one has no items.
     */
    record SearchPage(List<FeedCard> items, int page, int pageSize, int totalItems, int totalPages,
            Facets facets) {}

    record BrandSuggestion(String key, String name, String collection, int productCount) {}

    record Suggestions(List<BrandSuggestion> brands, List<CategoryFacet> categories, List<FeedCard> products) {}

    private final SearchRepository repository;
    private final FeedRepository cards;

    SearchService(SearchRepository repository, FeedRepository cards) {
        this.repository = repository;
        this.cards = cards;
    }

    @Transactional(readOnly = true)
    SearchPage search(String q, Filters filters, String sort, Integer page, Integer pageSize) {
        int size = pageSize == null ? DEFAULT_PAGE_SIZE : pageSize;
        if (size < 1 || size > MAX_PAGE_SIZE) {
            throw invalid("pageSize", "pageSize must be 1…" + MAX_PAGE_SIZE);
        }
        int number = page == null ? 1 : page;
        if (number < 1 || number > MAX_PAGE) {
            throw invalid("page", "page must be 1…" + MAX_PAGE);
        }
        Sort order = parseSort(sort);
        long offset = (long) (number - 1) * size;
        Matches matches = match(q);
        List<Hit> passing = matches.hits().stream().filter(passes(filters)).toList();
        List<Hit> sorted = new ArrayList<>(passing);
        sorted.sort(comparator(order));
        List<UUID> pageIds = sorted.stream().skip(offset).limit(size).map(Hit::id).toList();
        int totalPages = (sorted.size() + size - 1) / size;
        return new SearchPage(cards.publishedByIds(pageIds), number, size, sorted.size(), totalPages,
            facets(matches.hits(), filters));
    }

    @Transactional(readOnly = true)
    Suggestions suggest(String q) {
        Matches matches = match(q);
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
        List<UUID> top = matches.hits().stream().limit(5).map(Hit::id).toList();
        return new Suggestions(brands, categories, cards.publishedByIds(top));
    }

    // ---------- the query ----------

    private record ScoredBrand(BrandRow row, double score) {}

    private record Matches(List<Hit> hits, List<ScoredBrand> brands) {}

    private Matches match(String raw) {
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
            ids(brands, BrandRow.Kind.MARKETPLACE));
        return new Matches(hits, brands);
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
            && (f.maxPrice() == null || hit.priceUah() <= f.maxPrice());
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
            filters.minPrice(), filters.maxPrice());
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
        Facets all = facets(hits);
        return new Facets(all.brands(), all.categories(), all.sizes(), colorFacets, all.price());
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
        };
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
            default -> throw invalid("sort", "sort must be relevance, price_asc, price_desc or newest");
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
