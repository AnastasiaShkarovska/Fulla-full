package ua.fulla.bonus;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.SessionAccount;

/** «Бонусний рахунок»: ROLE_BUYER only (SecurityConfig); the buyer comes from the session. */
@RestController
class BonusController {

    private final BonusService service;

    BonusController(BonusService service) {
        this.service = service;
    }

    /** {@code { balanceUah, history: [{ amountUah, reason, orderNumber?, createdAt }] }}, newest first. */
    @GetMapping("/api/buyer/bonuses")
    BonusService.Account bonuses(@AuthenticationPrincipal SessionAccount buyer) {
        return service.account(buyer.accountId());
    }
}
