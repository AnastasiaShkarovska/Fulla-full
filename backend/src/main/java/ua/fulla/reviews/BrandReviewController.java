package ua.fulla.reviews;

import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.SessionAccount;
import ua.fulla.reviews.ReviewViews.BrandPage;
import ua.fulla.reviews.ReviewViews.Insight;
import ua.fulla.reviews.ReviewViews.NewCount;

/**
 * «Відгуки» of the brand cabinet (/brand/reviews): ROLE_BRAND ({@code /api/brand/**}), CSRF on
 * writes; only reviews of the session brand's own products (another brand's → 404).
 */
@RestController
class BrandReviewController {

    record ReplyRequest(String text) {}

    record SeenRequest(List<UUID> ids) {}

    private final ReviewService service;

    BrandReviewController(ReviewService service) {
        this.service = service;
    }

    /** {@code filter}: all (default), new, unanswered, low (1–3 ★); {@code productId} narrows to one product. */
    @GetMapping("/api/brand/reviews")
    BrandPage list(@AuthenticationPrincipal SessionAccount brand, @RequestParam(required = false) String filter,
            @RequestParam(required = false) UUID productId, @RequestParam(required = false) String cursor) {
        return service.brandPage(brand.accountId(), filter, productId, cursor);
    }

    @GetMapping("/api/brand/reviews/insights")
    List<Insight> insights(@AuthenticationPrincipal SessionAccount brand) {
        return service.insights(brand.accountId());
    }

    @GetMapping("/api/brand/reviews/new-count")
    NewCount newCount(@AuthenticationPrincipal SessionAccount brand) {
        return new NewCount(service.newCount(brand.accountId()));
    }

    /** An empty or blank text removes the reply. */
    @PutMapping("/api/brand/reviews/{id}/reply")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void reply(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id, @RequestBody ReplyRequest body) {
        service.reply(brand.accountId(), id, body.text());
    }

    @PostMapping("/api/brand/reviews/{id}/report")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void report(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id) {
        service.report(brand.accountId(), id);
    }

    @PostMapping("/api/brand/reviews/seen")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void seen(@AuthenticationPrincipal SessionAccount brand, @RequestBody SeenRequest body) {
        service.markSeen(brand.accountId(), body.ids());
    }
}
