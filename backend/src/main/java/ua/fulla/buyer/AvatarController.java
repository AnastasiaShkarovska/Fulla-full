package ua.fulla.buyer;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.SessionAccount;

/**
 * {@code /api/me/avatar} (api.md §2.3, ADR-0023): ROLE_BUYER only (SecurityConfig), CSRF on the
 * PUT. The buyer always comes from the session, never from the request.
 */
@RestController
class AvatarController {

    record AvatarRequest(
            @NotNull(message = "VALIDATION_FAILED: itemIds is required")
            @Size(max = AvatarCatalog.MAX_ITEMS, message = "VALIDATION_FAILED: too many itemIds")
            List<@NotNull(message = "VALIDATION_FAILED: itemIds must be strings") String> itemIds) {}

    record AvatarResponse(List<String> itemIds) {}

    private final AvatarService service;

    AvatarController(AvatarService service) {
        this.service = service;
    }

    @GetMapping("/api/me/avatar")
    AvatarResponse get(@AuthenticationPrincipal SessionAccount buyer) {
        return new AvatarResponse(service.items(buyer.accountId()));
    }

    @PutMapping("/api/me/avatar")
    AvatarResponse put(@AuthenticationPrincipal SessionAccount buyer, @Valid @RequestBody AvatarRequest body) {
        return new AvatarResponse(service.wear(buyer.accountId(), body.itemIds()));
    }
}
