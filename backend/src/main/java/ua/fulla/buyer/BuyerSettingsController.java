package ua.fulla.buyer;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.SessionAccount;

/**
 * {@code /api/me/settings}: the buyer's site settings, today only «Тема сайту». ROLE_BUYER only
 * (SecurityConfig, {@code /api/me/**}), CSRF on the PATCH; the buyer always comes from the session.
 */
@RestController
class BuyerSettingsController {

    /** PATCH body: a missing (null) field keeps its stored value. */
    record SettingsRequest(String theme) {}

    /** {@code theme}: auto | dark | eye; "auto" = «Світла», always the light theme. */
    record SettingsResponse(String theme) {}

    private final BuyerSettingsService service;

    BuyerSettingsController(BuyerSettingsService service) {
        this.service = service;
    }

    @GetMapping("/api/me/settings")
    SettingsResponse get(@AuthenticationPrincipal SessionAccount buyer) {
        return new SettingsResponse(service.theme(buyer.accountId()));
    }

    @PatchMapping("/api/me/settings")
    SettingsResponse patch(@AuthenticationPrincipal SessionAccount buyer, @RequestBody SettingsRequest body) {
        if (body.theme() != null) {
            service.saveTheme(buyer.accountId(), body.theme());
        }
        return new SettingsResponse(service.theme(buyer.accountId()));
    }
}
