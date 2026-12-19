package ua.fulla.feed;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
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
            @RequestParam(required = false) List<String> season,
            @RequestParam(required = false) Integer minPrice,
            @RequestParam(required = false) Integer maxPrice,
            @RequestParam(required = false) String gender,
            @RequestParam(required = false) String sale,
            @RequestParam(name = "new", required = false) String newOnly) {
        limiter.check(request);
        SearchService.Filters filters = new SearchService.Filters(SearchService.set(category), SearchService.set(brand),
            SearchService.set(size), SearchService.colors(color), minPrice, maxPrice,
            "1".equals(sale) || "true".equals(sale), "1".equals(newOnly) || "true".equals(newOnly),
            SearchService.seasons(season));
        return service.search(q, filters, sort, seed, page, pageSize, gender);
    }

    /** «Акції» in the menus is shown only when {@code count > 0}. */
    @GetMapping("/api/sales/summary")
    SearchService.SalesSummary salesSummary() {
        return service.salesSummary();
    }

    /**
     * {@code { queries: [≤ 5], brands: [≤ 3], categories: [≤ 3], products: [≤ 3], total }} while the
     * buyer types. The browser may keep an answer for 30 s (the same letters typed again, ⌫).
     */
    @GetMapping("/api/search/suggest")
    SearchService.Suggestions suggest(HttpServletRequest request, HttpServletResponse response,
            @RequestParam(required = false) String q) {
        limiter.check(request);
        SearchService.Suggestions suggestions = service.suggest(q);
        response.setHeader("Cache-Control", "private, max-age=30");
        return suggestions;
    }
}
