package ua.fulla.feed;

import java.util.EnumSet;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;
import ua.fulla.products.ProductCategory;
import ua.fulla.products.ProductGender;

/** The public swipe feed and catalogue (US-08.1, US-08.2), page by page (api.md §2.2 «Feed pages»). */
@Service
class FeedService {

    static final int DEFAULT_LIMIT = 300;
    static final int MAX_LIMIT = 1000;

    /**
     * The categories that have Published cards in each section, in the fixed order (ADR-0019):
     * {@code women} = women's cards only, {@code men} = men's cards only (unisex cards are in
     * neither section, only where no gender is chosen).
     */
    record SectionCategories(List<ProductCategory> women, List<ProductCategory> men) {}

    /** One page: its cards, the cursor of the next one (null = last page) and all Published cards. */
    record FeedPage(List<FeedCard> items, String nextCursor, int total) {}

    /** «Доповни образ»: the cards that go with one card (CompleteTheLook), best first. */
    record LookPage(List<FeedCard> items) {}

    private final FeedRepository repository;

    FeedService(FeedRepository repository) {
        this.repository = repository;
    }

    /**
     * «Доповни образ» of a Published card: up to six Published, in-stock cards that go with it
     * (CompleteTheLook); {@code []} when none do. 404 for an unknown or unpublished card.
     */
    LookPage completeTheLook(java.util.UUID id) {
        return completeTheLook(id, null);
    }

    /**
     * Like {@link #completeTheLook(java.util.UUID)}; {@code gender} («women» / «men», the section
     * the buyer is in) decides for a unisex card: women's things never get men's ones and back.
     */
    LookPage completeTheLook(java.util.UUID id, String gender) {
        ProductGender requested = section(gender);
        List<FeedCard> found = repository.publishedByIds(List.of(id));
        if (found.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Unknown or unpublished product");
        }
        FeedCard base = found.getFirst();
        ProductGender look = CompleteTheLook.sectionOf(base.gender(), base.name(), requested);
        List<CompleteTheLook.Item> candidates = CompleteTheLook.sameSection(look, repository.lookCandidates(
            CompleteTheLook.categoriesFor(base.category()), look));
        return new LookPage(repository.publishedByIds(CompleteTheLook.pick(CompleteTheLook.Item.of(base), candidates)));
    }

    /** {@code limit} null = 300; {@code cursor} null = the first page. 400 for anything else invalid. */
    FeedPage page(Integer limit, String cursor) {
        return page(limit, cursor, null);
    }

    /** {@code gender} null or empty = every card; «women» / «men» = only that gender's cards. */
    FeedPage page(Integer limit, String cursor, String gender) {
        return page(limit, cursor, gender, null);
    }

    /**
     * Like {@link #page(Integer, String, String)}, only one brand's cards when {@code brand} is
     * set: a brand key ({@link BrandKey}, as in {@code GET /api/brands}) or a brand name. A brand
     * with no Published cards gives an empty page, not an error.
     */
    FeedPage page(Integer limit, String cursor, String gender, String brand) {
        ProductGender section = section(gender);
        int size = limit == null ? DEFAULT_LIMIT : limit;
        if (size < 1 || size > MAX_LIMIT) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, "limit must be 1…" + MAX_LIMIT);
        }
        FeedCursor after = null;
        if (cursor != null && !cursor.isEmpty()) {
            after = FeedCursor.decode(cursor).orElseThrow(() ->
                new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, "Unknown cursor"));
        }
        List<String> brandNames = brandNames(brand);
        if (brandNames != null && brandNames.isEmpty()) {
            return new FeedPage(List.of(), null, 0);
        }
        FeedRepository.Page page = repository.page(after, size, section, brandNames);
        return new FeedPage(page.items(), page.next() == null ? null : page.next().encode(),
            repository.countPublished(section, brandNames));
    }

    /**
     * The spellings of the brand names in the feed that have the key of {@code brand}; null when
     * no brand is asked for. The key is computed in Java (NFKC, apostrophes…), not in SQL.
     */
    private List<String> brandNames(String brand) {
        if (brand == null || brand.isBlank()) {
            return null;
        }
        String key = BrandKey.of(brand);
        return repository.publishedBrandNames().stream()
            .filter(name -> BrandKey.of(name).equals(key))
            .toList();
    }

    SectionCategories sectionCategories() {
        EnumSet<ProductCategory> women = EnumSet.noneOf(ProductCategory.class);
        EnumSet<ProductCategory> men = EnumSet.noneOf(ProductCategory.class);
        for (String[] pair : repository.publishedCategoryGenders()) {
            ProductCategory category = ProductCategory.fromKey(pair[0]).orElse(ProductCategory.OTHER);
            ProductGender gender = ProductGender.fromKey(pair[1]).orElse(ProductGender.UNISEX);
            if (gender == ProductGender.WOMEN) {
                women.add(category);
            }
            if (gender == ProductGender.MEN) {
                men.add(category);
            }
        }
        return new SectionCategories(List.copyOf(women), List.copyOf(men));
    }

    /** null / "" → no section; «women» / «men» → that one; anything else (unisex too) → 400. */
    static ProductGender section(String gender) {
        if (gender == null || gender.isEmpty()) {
            return null;
        }
        return switch (gender) {
            case "women" -> ProductGender.WOMEN;
            case "men" -> ProductGender.MEN;
            default -> throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED,
                "gender must be women or men");
        };
    }
}
