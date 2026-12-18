package ua.fulla.common;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * {@code fulla.platform-funded-discounts} (ADR-0033, env {@code FULLA_PLATFORM_FUNDED_DISCOUNTS},
 * default {@code false}). The money of an order goes to each brand's own LiqPay, so FULLA can't
 * pay for its own promotions: while off, promo codes, «Щасливий свайп», FULLA+ −5 %, bonus
 * spending and cashback are not applied. The brand's own sale price always is.
 */
@Component
public class PlatformDiscounts {

    private final boolean enabled;

    PlatformDiscounts(@Value("${fulla.platform-funded-discounts:false}") boolean enabled) {
        this.enabled = enabled;
    }

    public boolean enabled() {
        return enabled;
    }
}
