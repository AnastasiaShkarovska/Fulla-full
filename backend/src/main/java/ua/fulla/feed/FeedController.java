package ua.fulla.feed;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** {@code GET /api/feed?limit=&cursor=} (api.md §2.2 «Feed pages»): public, no session needed. */
@RestController
class FeedController {

    private final FeedService service;

    FeedController(FeedService service) {
        this.service = service;
    }

    /**
     * {@code { items: FeedCard[], nextCursor, total }}; an empty list is valid (US-08.1 CL).
     * {@code gender=women|men}: only that section, unisex cards included; left out = every card.
     */
    @GetMapping("/api/feed")
    FeedService.FeedPage feed(@RequestParam(required = false) Integer limit,
            @RequestParam(required = false) String cursor,
            @RequestParam(required = false) String gender) {
        return service.page(limit, cursor, gender);
    }

    /** {@code { women: ["dresses", …], men: [...] }}: the categories with cards in each section. */
    @GetMapping("/api/feed/categories")
    FeedService.SectionCategories categories() {
        return service.sectionCategories();
    }
}
