package ua.fulla.payments;

/**
 * How a brand can be paid on FULLA (ADR-0033): {@code card} = its LiqPay keys are verified (or
 * the dev / test fake provider is on), {@code cod} = it turned on «Приймати накладений платіж».
 * Neither = its cards can't go to the cart («Бренд ще не налаштував оплату»).
 */
public record PaymentCapability(boolean card, boolean cod) {

    public static final PaymentCapability NONE = new PaymentCapability(false, false);

    public boolean any() {
        return card || cod;
    }
}
