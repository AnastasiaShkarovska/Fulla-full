package ua.fulla.common;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** {@code GET /api/config} (ADR-0029): the feature flags the SPA needs. Public. */
@RestController
class ConfigController {

    record ConfigResponse(boolean checkoutEnabled) {}

    private final CheckoutProperties checkout;

    ConfigController(CheckoutProperties checkout) {
        this.checkout = checkout;
    }

    @GetMapping("/api/config")
    ConfigResponse config() {
        return new ConfigResponse(checkout.enabled());
    }
}
