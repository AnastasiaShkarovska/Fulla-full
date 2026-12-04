package ua.fulla.feed;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.AttemptLimiter;

/**
 * {@code GET /api/search} and {@code GET /api/search/suggest} (api.md §2.2 «Search», ADR-0025):
 * public, like the feed; at most {@code fulla.search.max-requests-per-minute} per IP address
 * (both together), above it 429.
 */
@RestController
class SearchController {

    private final SearchService service;
    private final AttemptLimiter limiter;

    SearchController(SearchService service,
            @Value("${fulla.search.max-requests-per-minute:120}") int maxPerMinute) {
        this.service = service;
        this.limiter = AttemptLimiter.perMinute(maxPerMinute, "Too many search requests, try again in a minute");
    }

    /** {@code { items: FeedCard[], page, pageSize, totalItems, totalPages, facets }}. */
    @GetMapping("/api/search")
    SearchService.SearchPage search(HttpServletRequest request,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer pageSize,
            @RequestParam(required = false) String sort,
            @RequestParam(required = false) String seed,
            @RequestParam(required = false) List<String> category,
            @RequestParam(required = false) List<String> brand,
            @RequestParam(required = false) List<String> size,
            @RequestParam(required = false) List<String> color,
            @RequestParam(required = false) Integer minPrice,
            @RequestParam(required = false) Integer maxPrice) {
        limiter.check(request);
        SearchService.Filters filters = new SearchService.Filters(SearchService.set(category), SearchService.set(brand),
            SearchService.set(size), SearchService.colors(color), minPrice, maxPrice);
        return service.search(q, filters, sort, seed, page, pageSize);
    }

    /** {@code { brands: [≤ 3], categories: [≤ 3], products: [≤ 5] }} while the buyer types. */
    @GetMapping("/api/search/suggest")
    SearchService.Suggestions suggest(HttpServletRequest request, @RequestParam(required = false) String q) {
        limiter.check(request);
        return service.suggest(q);
    }
}
