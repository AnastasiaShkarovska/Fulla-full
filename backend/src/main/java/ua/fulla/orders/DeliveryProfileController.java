package ua.fulla.orders;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.SessionAccount;

/**
 * «Дані для доставки» (/account, prefilled on /checkout): {@code GET /api/me/delivery-profile}
 * answers 200 with the saved profile or 204 when there is none yet; {@code PUT} creates or
 * replaces it with the /checkout rules. ROLE_BUYER and CSRF (SecurityConfig, /api/me/**); the
 * buyer is always the session's.
 */
@RestController
class DeliveryProfileController {

    private final DeliveryProfileService service;

    DeliveryProfileController(DeliveryProfileService service) {
        this.service = service;
    }

    @GetMapping("/api/me/delivery-profile")
    ResponseEntity<DeliveryProfile> get(@AuthenticationPrincipal SessionAccount principal) {
        return service.find(principal.accountId())
            .map(ResponseEntity::ok)
            .orElseGet(() -> ResponseEntity.noContent().build());
    }

    @PutMapping("/api/me/delivery-profile")
    DeliveryProfile put(@AuthenticationPrincipal SessionAccount principal, @RequestBody DeliveryProfileForm form) {
        return service.save(principal.accountId(), form);
    }
}
