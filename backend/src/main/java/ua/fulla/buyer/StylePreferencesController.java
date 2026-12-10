package ua.fulla.buyer;

import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.SessionAccount;

/**
 * {@code /api/me/style-preferences} («Твій стиль», /account/style): ROLE_BUYER only
 * (SecurityConfig, {@code /api/me/**}), CSRF on. The buyer always comes from the session.
 */
@RestController
class StylePreferencesController {

    /** PUT body: the whole set; a missing list is empty, a missing personalFeed is true. */
    record StylePreferencesRequest(
            List<String> brands,
            List<String> colors,
            List<String> dislikedColors,
            List<String> styles,
            List<String> topSizes,
            List<String> bottomSizes,
            List<String> categories,
            List<String> fits,
            List<String> occasions,
            Integer budgetMinUah,
            Integer budgetMaxUah,
            Boolean personalFeed) {}

    private final StylePreferencesService service;

    StylePreferencesController(StylePreferencesService service) {
        this.service = service;
    }

    @GetMapping("/api/me/style-preferences")
    StylePreferences get(@AuthenticationPrincipal SessionAccount buyer) {
        return service.get(buyer.accountId());
    }

    @PutMapping("/api/me/style-preferences")
    StylePreferences put(@AuthenticationPrincipal SessionAccount buyer, @RequestBody StylePreferencesRequest body) {
        return service.save(buyer.accountId(), new StylePreferences(body.brands(), body.colors(),
            body.dislikedColors(), body.styles(), body.topSizes(), body.bottomSizes(), body.categories(), body.fits(),
            body.occasions(), body.budgetMinUah(), body.budgetMaxUah(),
            body.personalFeed() == null || body.personalFeed(), null));
    }
}
