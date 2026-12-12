package ua.fulla.orders;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonInclude.Include;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * «Знижки й акції»: what an order costs. Pure arithmetic, no database: OrderService gives it the
 * fresh prices and what the buyer may use, and the same numbers are shown (quote) and charged
 * (order). The steps, in this order, each rounded DOWN to a whole hryvnia, nothing below 1 UAH:
 * <ol>
 *   <li>the lines at the brand's sale price (already in {@link Line#unitPriceUah});</li>
 *   <li>«Щасливий свайп»: −percent on one item of the lucky product;</li>
 *   <li>the promo code: −percent or −amount on the sum (if the sum reaches its minimum);</li>
 *   <li>FULLA+: −5 % on the sum;</li>
 *   <li>bonuses: at most 30 % of the sum after the other discounts, and at most the balance.</li>
 * </ol>
 */
final class Discounts {

    static final int PLUS_PERCENT = 5;
    static final int BONUS_MAX_PERCENT = 30;

    private Discounts() {}

    enum Kind { LUCKY, PROMO, PLUS, BONUS }

    /** One cart line: the price to pay now and the brand's old price (null without a sale). */
    record Line(UUID productId, int unitPriceUah, Integer oldPriceUah, int quantity) {}

    /** A code that passed its checks (dates, uses, first order); the minimum is checked here. */
    record Promo(String code, Integer percent, Integer amountUah, int minOrderUah) {}

    /** «Щасливий свайп» of the buyer: −percent on one item of this product. */
    record Lucky(UUID productId, int percent) {}

    /** One discount line of the summary, in the order it was applied. */
    record Discount(Kind kind, int amountUah, @JsonInclude(Include.NON_NULL) Integer percent,
            @JsonInclude(Include.NON_NULL) String code) {}

    /** Bonuses of a buyer: the balance and how many can be spent on this order. */
    record Bonuses(int balanceUah, int maxUah) {}

    /**
     * @param itemsUah       the lines at their current (sale) prices
     * @param saleSavingsUah what the brands' sales save against the old prices (shown only)
     * @param bonuses        a buyer's balance and limit; null for a guest
     */
    record Quote(int itemsUah, int saleSavingsUah, List<Discount> discounts, int totalUah,
            @JsonInclude(Include.NON_NULL) String promoCode, @JsonInclude(Include.NON_NULL) Bonuses bonuses) {

        int amount(Kind kind) {
            return discounts.stream().filter(d -> d.kind() == kind).mapToInt(Discount::amountUah).sum();
        }

        Integer promoPercent() {
            return discounts.stream().filter(d -> d.kind() == Kind.PROMO).map(Discount::percent).findFirst()
                .orElse(null);
        }
    }

    /** The promo code's sum is below its minimum: {@code 409 PROMO_MIN_ORDER}. */
    static final class BelowMinimum extends RuntimeException {
        BelowMinimum() {
            super("The order is below the promo code's minimum", null, false, false);
        }
    }

    /** {@code value × (100 − percent) / 100}, rounded down, at least 1. */
    static int minusPercent(int value, int percent) {
        return (int) Math.max(1, (long) value * (100 - percent) / 100);
    }

    /**
     * @param lucky        the buyer's active «Щасливий свайп» (null: none)
     * @param promo        the checked code (null: none)
     * @param plus         FULLA+ is active
     * @param bonusBalance the buyer's balance; null for a guest (no bonuses)
     * @param useBonuses   «Списати бонуси» is on
     * @throws BelowMinimum when the code's minimum is not reached
     */
    static Quote quote(List<Line> lines, Lucky lucky, Promo promo, boolean plus, Integer bonusBalance,
            boolean useBonuses) {
        int items = 0;
        int savings = 0;
        for (Line line : lines) {
            items += line.unitPriceUah() * line.quantity();
            if (line.oldPriceUah() != null && line.oldPriceUah() > line.unitPriceUah()) {
                savings += (line.oldPriceUah() - line.unitPriceUah()) * line.quantity();
            }
        }
        List<Discount> discounts = new ArrayList<>();
        int sum = items;

        if (lucky != null) {
            Line line = lines.stream().filter(l -> l.productId().equals(lucky.productId())).findFirst().orElse(null);
            if (line != null) {
                int cut = line.unitPriceUah() - minusPercent(line.unitPriceUah(), lucky.percent());
                if (cut > 0 && sum - cut >= 1) {
                    sum -= cut;
                    discounts.add(new Discount(Kind.LUCKY, cut, lucky.percent(), null));
                }
            }
        }

        if (promo != null) {
            if (sum < promo.minOrderUah()) {
                throw new BelowMinimum();
            }
            int after = promo.percent() != null ? minusPercent(sum, promo.percent())
                : Math.max(1, sum - promo.amountUah());
            if (after < sum) {
                discounts.add(new Discount(Kind.PROMO, sum - after, promo.percent(), promo.code()));
                sum = after;
            }
        }

        if (plus) {
            int after = minusPercent(sum, PLUS_PERCENT);
            if (after < sum) {
                discounts.add(new Discount(Kind.PLUS, sum - after, PLUS_PERCENT, null));
                sum = after;
            }
        }

        Bonuses bonuses = null;
        if (bonusBalance != null) {
            int max = Math.max(0, Math.min(Math.min(bonusBalance, (int) ((long) sum * BONUS_MAX_PERCENT / 100)),
                sum - 1));
            bonuses = new Bonuses(Math.max(0, bonusBalance), max);
            if (useBonuses && max > 0) {
                discounts.add(new Discount(Kind.BONUS, max, null, null));
                sum -= max;
            }
        }
        return new Quote(items, savings, List.copyOf(discounts), sum, promo == null ? null : promo.code(), bonuses);
    }
}
