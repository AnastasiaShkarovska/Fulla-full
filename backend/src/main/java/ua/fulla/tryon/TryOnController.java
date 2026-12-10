package ua.fulla.tryon;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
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
 * {@code {"productId": "<uuid>"}}; the answer is the picture itself, never cached, with
 * {@code X-Try-On-Mode: demo | external | fallback} (fallback = the real service failed or is
 * busy, this is the demo picture).
 */
@RestController
class TryOnController {

    record TryOnRequest(@NotNull(message = "VALIDATION_FAILED: productId is required") UUID productId) {}

    private final TryOnService service;

    TryOnController(TryOnService service) {
        this.service = service;
    }

    @PostMapping("/api/try-on")
    ResponseEntity<byte[]> tryOn(@AuthenticationPrincipal SessionAccount buyer, @Valid @RequestBody TryOnRequest body) {
        TryOnService.Picture picture = service.tryOn(buyer.accountId(), body.productId());
        return ResponseEntity.ok()
            .contentType(MediaType.parseMediaType(picture.result().contentType()))
            .header("X-Content-Type-Options", "nosniff")
            .header("X-Try-On-Mode", picture.mode())
            .header(HttpHeaders.CACHE_CONTROL, "private, no-store")
            .body(picture.result().bytes());
    }
}
