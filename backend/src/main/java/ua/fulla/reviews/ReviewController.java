package ua.fulla.reviews;

import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;
import ua.fulla.common.SessionAccount;
import ua.fulla.reviews.ReviewService.WriteRequest;
import ua.fulla.reviews.ReviewViews.Item;
import ua.fulla.reviews.ReviewViews.Page;
import ua.fulla.reviews.ReviewViews.Reviewable;

/**
 * Product reviews on the buyer side. Reading is public; {@code …/reviews/mine} is ROLE_BUYER
 * (SecurityConfig) with CSRF on PUT and DELETE. The buyer always comes from the session.
 */
@RestController
class ReviewController {

    private final ReviewService service;

    ReviewController(ReviewService service) {
        this.service = service;
    }

    /** {@code sort}: new (default), best, worst; {@code cursor}: nextCursor of the previous page. */
    @GetMapping("/api/products/{id}/reviews")
    Page list(@PathVariable UUID id, @RequestParam(required = false) String sort,
            @RequestParam(required = false) String cursor, @AuthenticationPrincipal SessionAccount viewer) {
        return service.page(id, sort, cursor, buyerId(viewer));
    }

    /** The buyer's own review, to edit it; 404 when there is none. */
    @GetMapping("/api/products/{id}/reviews/mine")
    Item mine(@PathVariable UUID id, @AuthenticationPrincipal SessionAccount buyer) {
        return service.mine(id, buyer.accountId()).orElseThrow(
            () -> new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "No review of this buyer"));
    }

    @PutMapping("/api/products/{id}/reviews/mine")
    Item write(@PathVariable UUID id, @AuthenticationPrincipal SessionAccount buyer,
            @RequestBody WriteRequest body) {
        return service.write(id, buyer.accountId(), body);
    }

    @DeleteMapping("/api/products/{id}/reviews/mine")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable UUID id, @AuthenticationPrincipal SessionAccount buyer) {
        service.delete(id, buyer.accountId());
    }

    /** «Що я можу оцінити»: the buyer's received lines without a review, and the reviewed ones. */
    @GetMapping("/api/me/reviewable")
    Reviewable reviewable(@AuthenticationPrincipal SessionAccount buyer) {
        return service.reviewable(buyer.accountId());
    }

    private static UUID buyerId(SessionAccount account) {
        return account != null && account.accountType() == SessionAccount.AccountType.BUYER
            ? account.accountId() : null;
    }
}
