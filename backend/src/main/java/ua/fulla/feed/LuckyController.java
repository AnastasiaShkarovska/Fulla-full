package ua.fulla.feed;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.SessionAccount;

/** «Щасливий свайп»: ROLE_BUYER only (SecurityConfig); guests never get one. */
@RestController
class LuckyController {

    record LuckyRequest(@NotNull(message = "VALIDATION_FAILED: productId is required") UUID productId) {}

    /** {@code { offer: { productId, percent, expiresAt } | null }}. */
    record LuckyResponse(LuckyService.Offer offer) {}

    private final LuckyService service;

    LuckyController(LuckyService service) {
        this.service = service;
    }

    /** After each like / skip, with the card about to be shown. */
    @PostMapping("/api/feed/lucky")
    LuckyResponse next(@AuthenticationPrincipal SessionAccount buyer, @Valid @RequestBody LuckyRequest request) {
        return new LuckyResponse(service.next(buyer.accountId(), request.productId()).orElse(null));
    }

    @GetMapping("/api/feed/lucky")
    LuckyResponse active(@AuthenticationPrincipal SessionAccount buyer) {
        return new LuckyResponse(service.active(buyer.accountId()).orElse(null));
    }
}
