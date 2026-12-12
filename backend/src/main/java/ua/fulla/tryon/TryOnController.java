package ua.fulla.tryon;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.SessionAccount;

/**
 * {@code POST /api/try-on} (ADR-0030): ROLE_BUYER (SecurityConfig), CSRF on. Body
 * {@code {"productId": "<uuid>", "baseProductId": "<uuid>"?}}; the answer is the picture itself, never cached, with
 * {@code X-Try-On-Mode: demo | external | fallback} (fallback = the real service failed or is
 * busy, this is the demo picture).
 */
@RestController
class TryOnController {

    /**
     * {@code baseProductId} (optional): «Доповни образ» — the product already tried on; the answer
     * shows both, {@code productId} put on top of it. {@code baseProductIds} (optional, 2 or
     * more): «Приміряти образ» — the things worn before it, in order (the first on the photo).
     */
    record TryOnRequest(@NotNull(message = "VALIDATION_FAILED: productId is required") UUID productId,
            UUID baseProductId, List<UUID> baseProductIds) {}

    private final TryOnService service;

    TryOnController(TryOnService service) {
        this.service = service;
    }

    @PostMapping("/api/try-on")
    ResponseEntity<byte[]> tryOn(@AuthenticationPrincipal SessionAccount buyer, @Valid @RequestBody TryOnRequest body) {
        TryOnService.Picture picture = body.baseProductIds() != null && body.baseProductIds().size() >= 2
            ? service.tryOnOutfit(buyer.accountId(), body.baseProductIds(), body.productId())
            : service.tryOn(buyer.accountId(), body.productId(), body.baseProductId());
        return ResponseEntity.ok()
            .contentType(MediaType.parseMediaType(picture.result().contentType()))
            .header("X-Content-Type-Options", "nosniff")
            .header("X-Try-On-Mode", picture.mode())
            .header(HttpHeaders.CACHE_CONTROL, "private, no-store")
            .body(picture.result().bytes());
    }
}
