package ua.fulla.feed;

import org.springframework.context.i18n.LocaleContextHolder;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import ua.fulla.buyer.FavoritesService;
import ua.fulla.buyer.SwipeHistoryService;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;
import ua.fulla.orders.OrderService;
import ua.fulla.products.ProductGender;

/**
 * «Для тебе» (GET / POST /api/recommendations): the rows of {@link Recommendations} with the
 * cards the buyer sees. A logged-in buyer's likes, purchases and swipes come from the DB; a guest
 * sends the likes (and skips) kept in the browser.
 */
@Service
class RecommendationsService {

    /** What the guest's browser keeps at most (FAVORITES_LIMIT_GUEST) and the swipes of 14 days. */
    static final int MAX_GUEST_LIKES = 50;
    static final int MAX_GUEST_SKIPS = 500;
    private static final String GUEST_SEED = "guest";

    /** The «Усі →» link of a row: catalogue keys, null = no such filter. */
    record RowFilters(@JsonInclude(JsonInclude.Include.NON_NULL) String category,
            @JsonInclude(JsonInclude.Include.NON_NULL) String brand,
            @JsonInclude(JsonInclude.Include.NON_NULL) String color) {}

    /** One row as the API sends it. */
    record RowView(String kind, String title, String subtitle,
            @JsonInclude(JsonInclude.Include.NON_NULL) FeedCard sourceProduct,
            @JsonInclude(JsonInclude.Include.NON_NULL) String brandName,
            @JsonInclude(JsonInclude.Include.NON_NULL) String brandLogoUrl,
            RowFilters filters, List<FeedCard> items) {}

    record RecommendationsPage(List<RowView> rows) {}

    private final FeedRepository cards;
    private final BrandListService brands;
    private final FavoritesService favorites;
    private final SwipeHistoryService swipes;
    private final OrderService orders;

    RecommendationsService(FeedRepository cards, BrandListService brands, FavoritesService favorites,
            SwipeHistoryService swipes, OrderService orders) {
        this.cards = cards;
        this.brands = brands;
        this.favorites = favorites;
        this.swipes = swipes;
        this.orders = orders;
    }

    /** A logged-in buyer: everything from the DB. */
    RecommendationsPage forBuyer(UUID buyerId, String gender) {
        List<UUID> liked = favorites.likedIds(buyerId);
        List<UUID> bought = orders.boughtProductIds(buyerId);
        Set<UUID> excluded = new HashSet<>(liked);
        excluded.addAll(bought);
        excluded.addAll(swipes.swipedIds(buyerId));
        return page(buyerId.toString(), liked, bought, excluded, FeedService.section(gender));
    }

    /** A guest: the liked IDs of the browser (oldest first, ≤ 50) and its skipped ones. */
    RecommendationsPage forGuest(List<UUID> likedIds, List<UUID> skippedIds, String gender) {
        List<UUID> liked = likedIds == null ? List.of() : likedIds.stream().filter(Objects::nonNull).toList();
        List<UUID> skipped = skippedIds == null ? List.of() : skippedIds.stream().filter(Objects::nonNull).toList();
        if (liked.size() > MAX_GUEST_LIKES || skipped.size() > MAX_GUEST_SKIPS) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED,
                "At most " + MAX_GUEST_LIKES + " likedIds and " + MAX_GUEST_SKIPS + " skippedIds");
        }
        Set<UUID> excluded = new HashSet<>(liked);
        excluded.addAll(skipped);
        return page(GUEST_SEED, liked, List.of(), excluded, FeedService.section(gender));
    }

    private RecommendationsPage page(String seed, List<UUID> likedIds, List<UUID> boughtIds, Set<UUID> excluded,
            ProductGender requested) {
        if (likedIds.isEmpty() && boughtIds.isEmpty()) {
            return new RecommendationsPage(List.of());
        }
        List<Recommendations.Card> catalogue = cards.recommendationCards();
        Map<UUID, Recommendations.Card> byId = catalogue.stream()
            .collect(Collectors.toMap(Recommendations.Card::id, Function.identity(), (a, b) -> a));
        List<Recommendations.Card> liked = likedIds.stream().distinct().map(byId::get).filter(Objects::nonNull)
            .toList();
        List<Recommendations.Card> bought = boughtIds.stream().map(byId::get).filter(Objects::nonNull).toList();
        List<Recommendations.Row> rows = Recommendations.rows(
            new Recommendations.Input(seed, liked, bought, excluded, catalogue, requested));
        List<RowView> views = new ArrayList<>();
        for (Recommendations.Row row : rows) {
            views.add(view(row));
        }
        return new RecommendationsPage(views);
    }

    private RowView view(Recommendations.Row row) {
        List<FeedCard> items = cards.publishedByIds(row.items());
        FeedCard source = row.source() == null ? null
            : cards.publishedByIds(List.of(row.source().id())).stream().findFirst().orElse(null);
        RowFilters filters = new RowFilters(row.category(), row.brandKey(), row.color());
        // The titles are the only human text here: English when the page asks for it
        // (Accept-Language: en, sent by the English site; Spring puts it in LocaleContextHolder).
        boolean english = "en".equals(LocaleContextHolder.getLocale().getLanguage());
        return switch (row.kind()) {
            case LIKED -> new RowView("LIKED",
                english ? "Because you liked «" + row.source().item().name() + "»"
                    : "Бо тобі сподобались «" + row.source().item().name() + "»",
                row.brandName() + (english ? " · a similar cut and colour" : " · схожий крій і колір"), source,
                row.brandName(), null, filters, items);
            case BOUGHT -> new RowView("BOUGHT",
                english ? "Because you bought «" + row.source().item().name() + "»"
                    : "Бо ти купила «" + row.source().item().name() + "»",
                english ? "What goes with it" : "Що до нього пасує", source, row.brandName(), null, filters, items);
            case BRAND -> new RowView("BRAND",
                english ? "You often like " + row.brandName() : "Ти часто лайкаєш " + row.brandName(),
                english ? "New from the brand that you haven't seen yet" : "Новинки бренду, яких ти ще не бачила",
                null, row.brandName(), logoOf(row.brandKey()), filters, items);
        };
    }

    private String logoOf(String brandKey) {
        return brands.brands().stream().filter(brand -> brand.key().equals(brandKey))
            .map(BrandSummary::logoUrl).filter(Objects::nonNull).findFirst().orElse(null);
    }
}
