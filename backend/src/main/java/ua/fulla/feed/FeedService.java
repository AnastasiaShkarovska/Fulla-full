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
     * {@code women} = women's and unisex cards, {@code men} = men's and unisex cards.
     */
    record SectionCategories(List<ProductCategory> women, List<ProductCategory> men) {}

    /** One page: its cards, the cursor of the next one (null = last page) and all Published cards. */
    record FeedPage(List<FeedCard> items, String nextCursor, int total) {}

    private final FeedRepository repository;

    FeedService(FeedRepository repository) {
        this.repository = repository;
    }

    /** {@code limit} null = 300; {@code cursor} null = the first page. 400 for anything else invalid. */
    FeedPage page(Integer limit, String cursor) {
        return page(limit, cursor, null);
    }

    /** {@code gender} null or empty = every card; «women» / «men» = that section (with unisex). */
    FeedPage page(Integer limit, String cursor, String gender) {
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
        FeedRepository.Page page = repository.page(after, size, section);
        return new FeedPage(page.items(), page.next() == null ? null : page.next().encode(),
            repository.countPublished(section));
    }

    SectionCategories sectionCategories() {
        EnumSet<ProductCategory> women = EnumSet.noneOf(ProductCategory.class);
        EnumSet<ProductCategory> men = EnumSet.noneOf(ProductCategory.class);
        for (String[] pair : repository.publishedCategoryGenders()) {
            ProductCategory category = ProductCategory.fromKey(pair[0]).orElse(ProductCategory.OTHER);
            ProductGender gender = ProductGender.fromKey(pair[1]).orElse(ProductGender.UNISEX);
            if (gender != ProductGender.MEN) {
                women.add(category);
            }
            if (gender != ProductGender.WOMEN) {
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
