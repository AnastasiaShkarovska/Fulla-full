package ua.fulla.orders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import ua.fulla.orders.Discounts.Discount;
import ua.fulla.orders.Discounts.Kind;
import ua.fulla.orders.Discounts.Line;
import ua.fulla.orders.Discounts.Lucky;
import ua.fulla.orders.Discounts.Promo;
import ua.fulla.orders.Discounts.Quote;

/** «Знижки й акції»: the order of the steps, rounding down at each one, never below 1 UAH. */
class DiscountsTest {

    static final UUID DRESS = UUID.randomUUID();
    static final UUID COAT = UUID.randomUUID();

    @Test
    void stepsGoInOrderAndEachRoundsDown() {
        // dress: sale 1999 (was 2499) × 1, coat 3333 × 2
        List<Line> lines = List.of(new Line(DRESS, 1999, 2499, 1), new Line(COAT, 3333, null, 2));
        Quote q = Discounts.quote(lines, new Lucky(DRESS, 10), new Promo("FULLA10", 10, null, 0), true, 10_000, true);

        assertThat(q.itemsUah()).isEqualTo(1999 + 6666);           // 8665
        assertThat(q.saleSavingsUah()).isEqualTo(500);
        // lucky: one dress 1999 → floor(1799.1) = 1799, −200 → 8465
        // promo −10 %: floor(7618.5) = 7618, −847
        // FULLA+ −5 %: floor(7237.1) = 7237, −381
        // bonuses ≤ 30 %: floor(2171.1) = 2171 → 5066
        assertThat(q.discounts()).containsExactly(
            new Discount(Kind.LUCKY, 200, 10, null),
            new Discount(Kind.PROMO, 847, 10, "FULLA10"),
            new Discount(Kind.PLUS, 381, 5, null),
            new Discount(Kind.BONUS, 2171, null, null));
        assertThat(q.totalUah()).isEqualTo(5066);
        assertThat(q.promoCode()).isEqualTo("FULLA10");
        assertThat(q.bonuses()).isEqualTo(new Discounts.Bonuses(10_000, 2171));
    }

    @Test
    void theLuckyDiscountIsOnOneItemOfTheProductOnly() {
        Quote q = Discounts.quote(List.of(new Line(DRESS, 1000, null, 3)), new Lucky(DRESS, 10), null, false, null,
            false);
        assertThat(q.amount(Kind.LUCKY)).isEqualTo(100);
        assertThat(q.totalUah()).isEqualTo(2900);
        // a lucky offer of a product that isn't in the cart does nothing
        Quote other = Discounts.quote(List.of(new Line(COAT, 1000, null, 1)), new Lucky(DRESS, 10), null, false,
            null, false);
        assertThat(other.discounts()).isEmpty();
    }

    @Test
    void anAmountCodeNeverTakesThePriceBelowOne() {
        Quote q = Discounts.quote(List.of(new Line(DRESS, 300, null, 1)), null, new Promo("MINUS500", null, 500, 0),
            false, null, false);
        assertThat(q.totalUah()).isEqualTo(1);
        assertThat(q.amount(Kind.PROMO)).isEqualTo(299);
        assertThat(Discounts.minusPercent(1, 90)).isEqualTo(1);
    }

    @Test
    void theMinimumIsCheckedOnTheSumBeforeTheCode() {
        // 1000 − lucky 100 = 900 < 1000: the code's minimum isn't reached
        assertThatThrownBy(() -> Discounts.quote(List.of(new Line(DRESS, 1000, null, 1)), new Lucky(DRESS, 10),
            new Promo("BIG", 10, null, 1000), false, null, false)).isInstanceOf(Discounts.BelowMinimum.class);
        Quote ok = Discounts.quote(List.of(new Line(DRESS, 1000, null, 1)), null, new Promo("BIG", 10, null, 1000),
            false, null, false);
        assertThat(ok.totalUah()).isEqualTo(900);
    }

    @Test
    void bonusesPayAtMostThirtyPercentAndAtMostTheBalance() {
        List<Line> lines = List.of(new Line(DRESS, 1000, null, 1));
        assertThat(Discounts.quote(lines, null, null, false, 5000, true).amount(Kind.BONUS)).isEqualTo(300);
        assertThat(Discounts.quote(lines, null, null, false, 120, true).amount(Kind.BONUS)).isEqualTo(120);
        // not switched on: shown as available, not spent
        Quote off = Discounts.quote(lines, null, null, false, 5000, false);
        assertThat(off.amount(Kind.BONUS)).isZero();
        assertThat(off.bonuses().maxUah()).isEqualTo(300);
        assertThat(off.totalUah()).isEqualTo(1000);
        // a guest has no bonuses at all
        assertThat(Discounts.quote(lines, null, null, false, null, true).bonuses()).isNull();
        // 3 UAH: 30 % rounds down to 0
        assertThat(Discounts.quote(List.of(new Line(DRESS, 3, null, 1)), null, null, false, 100, true).totalUah())
            .isEqualTo(3);
    }
}
