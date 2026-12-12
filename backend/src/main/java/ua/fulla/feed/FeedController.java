package ua.fulla.feed;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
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
     * {@code gender=women|men}: only that gender's cards (no unisex); left out = every card.
     * {@code brand=<brand key>}: only that brand's cards (the key of {@code GET /api/brands}).
     */
    @GetMapping("/api/feed")
    FeedService.FeedPage feed(@RequestParam(required = false) Integer limit,
            @RequestParam(required = false) String cursor,
            @RequestParam(required = false) String gender,
            @RequestParam(required = false) String brand) {
        return service.page(limit, cursor, gender, brand);
    }

    /**
     * «Доповни образ» in the try-on window (api.md §2.2): {@code { items: FeedCard[] }}, up to six
     * Published, in-stock cards that go with this one; 404 NOT_FOUND for an unknown or
     * unpublished card. {@code gender=women|men}: the section the buyer is in, used when the card
     * itself is unisex.
     */
    @GetMapping("/api/products/{id}/complete-the-look")
    FeedService.LookPage completeTheLook(@PathVariable java.util.UUID id,
            @RequestParam(required = false) String gender) {
        return service.completeTheLook(id, gender);
    }

    /** {@code { women: ["dresses", …], men: [...] }}: the categories with cards in each section. */
    @GetMapping("/api/feed/categories")
    FeedService.SectionCategories categories() {
        return service.sectionCategories();
    }
}
