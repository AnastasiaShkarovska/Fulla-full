package ua.fulla.payments;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.SessionAccount;

/**
 * «Оплата» in the brand cabinet (ADR-0033): ROLE_BRAND (SecurityConfig, /api/brand/**); 404 while
 * checkout is off (CheckoutFlagConfig). The brand is always the session's, never from the request.
 */
@RestController
class BrandPaymentSettingsController {

    private final BrandPaymentSettingsService service;

    BrandPaymentSettingsController(BrandPaymentSettingsService service) {
        this.service = service;
    }

    @GetMapping("/api/brand/payment-settings")
    BrandPaymentSettingsService.View get(@AuthenticationPrincipal SessionAccount brand) {
        return service.view(brand.accountId());
    }

    @PutMapping("/api/brand/payment-settings")
    BrandPaymentSettingsService.View put(@AuthenticationPrincipal SessionAccount brand,
            @RequestBody BrandPaymentSettingsService.SaveRequest body) {
        return service.save(brand.accountId(), body);
    }

    @PostMapping("/api/brand/payment-settings/verify")
    BrandPaymentSettingsService.View verify(@AuthenticationPrincipal SessionAccount brand) {
        return service.verify(brand.accountId());
    }
}
