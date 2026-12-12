package ua.fulla.buyer;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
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
 * {@code /api/me/favorites} (api.md §2.3, ADR-0012): ROLE_BUYER only (SecurityConfig). The buyer
 * always comes from the session, never from the request.
 */
@RestController
class FavoritesController {

    record FavoritesRequest(
            @NotNull(message = "VALIDATION_FAILED: productIds is required")
            @Size(max = FavoritesService.MAX_IDS_PER_REQUEST,
                  message = "VALIDATION_FAILED: at most 500 productIds per request")
            List<@NotNull(message = "VALIDATION_FAILED: productIds must be UUIDs") UUID> productIds) {}

    record FavoritesResponse(List<UUID> productIds) {}

    /** After a write: the full set, and the new IDs that did not fit under the limit. */
    record MergeResponse(List<UUID> productIds, List<UUID> skippedIds) {}

    private final FavoritesService service;

    FavoritesController(FavoritesService service) {
        this.service = service;
    }

    record PriceDropsResponse(List<FavoritesService.PriceDrop> items) {}

    /** «Вподобане подешевшало» (ROLE_BUYER, SecurityConfig). */
    @GetMapping("/api/buyer/favorites/price-drops")
    PriceDropsResponse priceDrops(@AuthenticationPrincipal SessionAccount buyer) {
        return new PriceDropsResponse(service.priceDrops(buyer.accountId()));
    }

    @GetMapping("/api/me/favorites")
    FavoritesResponse list(@AuthenticationPrincipal SessionAccount buyer) {
        return new FavoritesResponse(service.list(buyer.accountId()));
    }

    @PostMapping("/api/me/favorites")
    MergeResponse add(@AuthenticationPrincipal SessionAccount buyer, @Valid @RequestBody FavoritesRequest body) {
        FavoritesService.Merge merge = service.add(buyer.accountId(), body.productIds());
        return new MergeResponse(merge.productIds(), merge.skippedIds());
    }

    /** Removes one product from the buyer's «Вподобане»; idempotent (204 also when it was not there). */
    @DeleteMapping("/api/me/favorites/{productId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void remove(@AuthenticationPrincipal SessionAccount buyer, @PathVariable UUID productId) {
        service.remove(buyer.accountId(), productId);
    }
}
