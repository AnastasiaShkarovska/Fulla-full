package ua.fulla.common;

import java.time.LocalDate;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** {@code GET /api/config} (ADR-0029, ADR-0033): the feature flags the SPA needs. Public. */
@RestController
@EnableConfigurationProperties(CommissionProperties.class)
class ConfigController {

    /**
     * @param platformFundedDiscounts promo codes, bonuses, «Щасливий свайп», FULLA+ −5 % (ADR-0033)
     * @param freeUntil               until when FULLA is free for brands (/terms); null = not announced
     * @param newArrivalDays          «Новинки» (ADR-0036): a card is new this many days after its first
     *                                publication — {@link NewArrivals#NEW_ARRIVAL_DAYS}, for the page's texts
     * @param publicBaseUrl           the address buyers open ({@code FULLA_PUBLIC_BASE_URL}, no trailing «/»):
     *                                the QR code of a payment points there, so a phone can open it
     */
    record ConfigResponse(boolean checkoutEnabled, boolean platformFundedDiscounts, LocalDate freeUntil,
            int newArrivalDays, String publicBaseUrl) {}

    private final CheckoutProperties checkout;
    private final PlatformDiscounts discounts;
    private final CommissionProperties commission;

    ConfigController(CheckoutProperties checkout, PlatformDiscounts discounts, CommissionProperties commission) {
        this.checkout = checkout;
        this.discounts = discounts;
        this.commission = commission;
    }

    @GetMapping("/api/config")
    ConfigResponse config() {
        return new ConfigResponse(checkout.enabled(), discounts.enabled(), commission.freeUntil(),
            NewArrivals.NEW_ARRIVAL_DAYS, checkout.publicBaseUrl().replaceAll("/+$", ""));
    }
}
