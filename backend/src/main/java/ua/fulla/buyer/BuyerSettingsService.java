package ua.fulla.buyer;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;

/** «Тема сайту» of a logged-in buyer (GET / PATCH /api/me/settings). */
@Service
class BuyerSettingsService {

    /**
     * The allowed values, the same as the CHECK of buyer_accounts.theme (V20270109_1200). "auto"
     * is shown as «Світла» and is always the light theme, never by the system's dark mode; dark
     * only for "dark".
     */
    static final List<String> THEMES = List.of("auto", "dark", "eye");

    private final BuyerAccountRepository repository;

    BuyerSettingsService(BuyerAccountRepository repository) {
        this.repository = repository;
    }

    /** The stored theme; "auto" for a buyer who never chose one. */
    String theme(UUID buyerId) {
        return repository.theme(buyerId);
    }

    /** Stores one of {@link #THEMES}; anything else → 400 VALIDATION_FAILED on «theme». */
    void saveTheme(UUID buyerId, String theme) {
        if (!THEMES.contains(theme)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED,
                "theme: one of auto, dark, eye", Map.of("theme", ErrorCode.VALIDATION_FAILED));
        }
        repository.updateTheme(buyerId, theme);
    }
}
