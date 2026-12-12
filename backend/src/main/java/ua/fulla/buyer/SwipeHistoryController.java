package ua.fulla.buyer;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.SessionAccount;

/**
 * {@code /api/me/swipes} (ADR-0031 п. 3): ROLE_BUYER only (SecurityConfig). The buyer always
 * comes from the session, never from the request.
 */
@RestController
class SwipeHistoryController {

    record SwipeItem(
            @NotNull(message = "VALIDATION_FAILED: productId is required") UUID productId,
            /** ISO-8601 UTC; missing or in the future = now. */
            Instant swipedAt) {}

    record SwipesRequest(
            @NotNull(message = "VALIDATION_FAILED: items is required")
            @Size(max = SwipeHistoryService.MAX_PER_REQUEST,
                  message = "VALIDATION_FAILED: at most 500 items per request")
            List<@NotNull(message = "VALIDATION_FAILED: items must not be null") @Valid SwipeItem> items) {}

    record SwipesResponse(List<SwipeItem> items) {}

    private final SwipeHistoryService service;

    SwipeHistoryController(SwipeHistoryService service) {
        this.service = service;
    }

    @GetMapping("/api/me/swipes")
    SwipesResponse list(@AuthenticationPrincipal SessionAccount buyer) {
        return response(service.list(buyer.accountId()));
    }

    @PostMapping("/api/me/swipes")
    SwipesResponse add(@AuthenticationPrincipal SessionAccount buyer, @Valid @RequestBody SwipesRequest body) {
        return response(service.add(buyer.accountId(), body.items().stream()
            .map(item -> new SwipeHistoryRepository.Swipe(item.productId(), item.swipedAt()))
            .toList()));
    }

    /** «Повернути попередню»: the swipe is forgotten; idempotent (204 also when it was not there). */
    @DeleteMapping("/api/me/swipes/{productId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void remove(@AuthenticationPrincipal SessionAccount buyer, @PathVariable UUID productId) {
        service.remove(buyer.accountId(), productId);
    }

    private static SwipesResponse response(List<SwipeHistoryRepository.Swipe> swipes) {
        return new SwipesResponse(swipes.stream()
            .map(s -> new SwipeItem(s.productId(), s.swipedAt()))
            .toList());
    }
}
