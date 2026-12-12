package ua.fulla.feed;

import java.util.List;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.SessionAccount;

/**
 * «Для тебе» on /favorites. A logged-in buyer: GET (or POST, the body is then ignored) answers
 * from the account's likes, purchases and swipes. A guest: POST with the browser's likes; GET
 * without them answers no rows.
 */
@RestController
class RecommendationsController {

    /** The guest's browser: liked IDs oldest first (≤ 50), skipped IDs of the feed (≤ 500). */
    record GuestRequest(List<UUID> likedIds, List<UUID> skippedIds) {}

    private final RecommendationsService service;

    RecommendationsController(RecommendationsService service) {
        this.service = service;
    }

    @GetMapping("/api/recommendations")
    RecommendationsService.RecommendationsPage get(@AuthenticationPrincipal SessionAccount account,
            @RequestParam(required = false) String gender) {
        return isBuyer(account) ? service.forBuyer(account.accountId(), gender)
            : service.forGuest(List.of(), List.of(), gender);
    }

    @PostMapping("/api/recommendations")
    RecommendationsService.RecommendationsPage post(@AuthenticationPrincipal SessionAccount account,
            @RequestParam(required = false) String gender, @RequestBody(required = false) GuestRequest body) {
        if (isBuyer(account)) {
            return service.forBuyer(account.accountId(), gender);
        }
        return body == null ? service.forGuest(List.of(), List.of(), gender)
            : service.forGuest(body.likedIds(), body.skippedIds(), gender);
    }

    private static boolean isBuyer(SessionAccount account) {
        return account != null && account.accountType() == SessionAccount.AccountType.BUYER;
    }
}
