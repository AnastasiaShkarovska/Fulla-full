package ua.fulla.buyer;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;
import ua.fulla.feed.CatalogVocabulary;
import ua.fulla.products.ProductCategory;

/**
 * «Твій стиль» (GET / PUT /api/me/style-preferences): the buyer's optional preferences. Only
 * known values are stored — brands of the catalogue, colours of the «Колір» filter, the fixed
 * style, size, category, fit and occasion keys; anything else → 400 VALIDATION_FAILED with the
 * field. Duplicates are dropped, the order kept. The ordering itself happens in the browser
 * (features/feed, «Усі товари»): the server only keeps the choices.
 */
@Service
class StylePreferencesService {

    static final List<String> STYLES = List.of("basic", "classic", "casual", "sport", "street", "romantic",
        "minimal", "ethno", "evening");
    static final List<String> TOP_SIZES = List.of("XS", "S", "M", "L", "XL");
    static final List<String> BOTTOM_SIZES = List.of("XS", "S", "M", "L", "XL", "24", "25", "26", "27", "28", "29",
        "30", "31", "32", "33", "34");
    static final List<String> FITS = List.of("fitted", "straight", "oversized");
    static final List<String> OCCASIONS = List.of("everyday", "office", "date", "party", "travel");
    /** The slider's top: «до 20 000 грн»; a budget is whole hryvnias in [0, BUDGET_MAX]. */
    static final int BUDGET_MAX = 20_000;
    static final int MAX_BRANDS = 50;

    private final StylePreferencesRepository repository;
    private final CatalogVocabulary catalog;

    StylePreferencesService(StylePreferencesRepository repository, CatalogVocabulary catalog) {
        this.repository = repository;
        this.catalog = catalog;
    }

    /** The saved preferences, or the empty ones (personal feed on) for a buyer who never saved. */
    StylePreferences get(UUID buyerId) {
        return repository.find(buyerId).orElseGet(StylePreferences::empty);
    }

    /** Checks and stores the whole set (null lists count as empty). */
    StylePreferences save(UUID buyerId, StylePreferences request) {
        Map<String, ErrorCode> fields = new LinkedHashMap<>();
        Set<String> brandKeys = request.brands() == null || request.brands().isEmpty() ? Set.of() : catalog.brandKeys();
        List<String> brands = checked("brands", request.brands(), brandKeys::contains, MAX_BRANDS, fields);
        List<String> colors = checked("colors", request.colors(), catalog::isColorKey, 27, fields);
        List<String> disliked = checked("dislikedColors", request.dislikedColors(), catalog::isColorKey, 27, fields);
        if (colors.stream().anyMatch(disliked::contains)) {
            // A colour is either liked or «Не люблю», never both.
            fields.putIfAbsent("dislikedColors", ErrorCode.VALIDATION_FAILED);
        }
        List<String> styles = checked("styles", request.styles(), STYLES::contains, STYLES.size(), fields);
        List<String> top = checked("topSizes", request.topSizes(), TOP_SIZES::contains, TOP_SIZES.size(), fields);
        List<String> bottom = checked("bottomSizes", request.bottomSizes(), BOTTOM_SIZES::contains,
            BOTTOM_SIZES.size(), fields);
        List<String> categories = checked("categories", request.categories(),
            key -> !key.equals("other") && ProductCategory.fromKey(key).isPresent(), ProductCategory.values().length,
            fields);
        List<String> fits = checked("fits", request.fits(), FITS::contains, FITS.size(), fields);
        List<String> occasions = checked("occasions", request.occasions(), OCCASIONS::contains, OCCASIONS.size(),
            fields);
        Integer min = request.budgetMinUah();
        Integer max = request.budgetMaxUah();
        if (min != null && (min < 0 || min > BUDGET_MAX)) {
            fields.put("budgetMinUah", ErrorCode.VALIDATION_FAILED);
        }
        if (max != null && (max <= 0 || max > BUDGET_MAX)) {
            fields.put("budgetMaxUah", ErrorCode.VALIDATION_FAILED);
        }
        if (min != null && max != null && min > max) {
            fields.putIfAbsent("budgetMaxUah", ErrorCode.VALIDATION_FAILED);
        }
        if (!fields.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED,
                "Unknown style preference values: " + fields.keySet(), fields);
        }
        return repository.save(buyerId, new StylePreferences(brands, colors, disliked, styles, top, bottom,
            categories, fits, occasions, min, max, request.personalFeed(), null));
    }

    /** The values without duplicates (order kept); a field error when one is unknown or too many. */
    private static List<String> checked(String field, List<String> values, Predicate<String> known, int max,
            Map<String, ErrorCode> fields) {
        if (values == null) {
            return List.of();
        }
        Set<String> distinct = new LinkedHashSet<>();
        for (String value : values) {
            if (value == null || !known.test(value)) {
                fields.put(field, ErrorCode.VALIDATION_FAILED);
                return List.of();
            }
            distinct.add(value);
        }
        if (distinct.size() > max) {
            fields.put(field, ErrorCode.VALIDATION_FAILED);
            return List.of();
        }
        return new ArrayList<>(distinct);
    }
}
