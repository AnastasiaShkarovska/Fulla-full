package ua.fulla.rewards;

import java.time.Instant;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.SessionAccount;

/**
 * Brand rewards (ADR-0037): {@code GET /api/rewards} for everyone, {@code /api/cabinet/rewards}
 * for the brand (ROLE_BRAND) and {@code /api/admin/rewards} for the administrator (ROLE_ADMIN),
 * as SecurityConfig already guards those paths.
 */
@RestController
class RewardController {

    private final RewardService service;

    RewardController(RewardService service) {
        this.service = service;
    }

    @GetMapping("/api/rewards")
    RewardViews.PublicRewards publicRewards() {
        return service.publicRewards(Instant.now());
    }

    @GetMapping("/api/cabinet/rewards")
    RewardViews.Cabinet cabinet(@AuthenticationPrincipal SessionAccount brand) {
        return service.cabinet(brand.accountId(), Instant.now());
    }

    @GetMapping("/api/admin/rewards")
    RewardViews.AdminRewards admin() {
        return service.adminList(Instant.now());
    }

    @PostMapping("/api/admin/rewards/{brandId}/revoke")
    RewardViews.AdminRewards revoke(@AuthenticationPrincipal SessionAccount admin, @PathVariable UUID brandId,
            @RequestBody(required = false) RewardViews.RevokeRequest body) {
        return service.revoke(admin.accountId(), brandId, body, Instant.now());
    }
}
