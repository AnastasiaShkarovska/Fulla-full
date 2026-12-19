package ua.fulla.rewards;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

/** The rules of ADR-0037 at their edges (RewardRules: pure, no database). */
class RewardRulesTest {

    @Test
    void buyersFavoriteNeedsTenReviewsAndFourAndAHalf() {
        assertThat(RewardRules.buyersFavorite(10, 4.5)).isTrue();
        assertThat(RewardRules.buyersFavorite(9, 5.0)).isFalse();
        assertThat(RewardRules.buyersFavorite(10, 4.49)).isFalse();
        assertThat(RewardRules.buyersFavorite(10, null)).isFalse();
    }

    @Test
    void fastShippingNeedsNinetyPercentOfAtLeastTenOrders() {
        assertThat(RewardRules.fastShipping(9, 10)).isTrue();
        assertThat(RewardRules.fastShipping(8, 10)).isFalse();
        assertThat(RewardRules.fastShipping(9, 9)).isFalse();
        assertThat(RewardRules.fastShipping(18, 20)).isTrue();
        assertThat(RewardRules.fastShipping(17, 20)).isFalse();
    }

    @Test
    void fastRepliesNeedsAMedianBelowTwentyFourHoursOfFiveQuestions() {
        assertThat(RewardRules.fastReplies(5, 23.99)).isTrue();
        assertThat(RewardRules.fastReplies(5, 24.0)).isFalse();
        assertThat(RewardRules.fastReplies(4, 1.0)).isFalse();
        assertThat(RewardRules.fastReplies(5, null)).isFalse();
    }

    @Test
    void fewReturnsNeedsBelowFivePercentOfTwentyItems() {
        assertThat(RewardRules.fewReturns(0, 20)).isTrue();
        assertThat(RewardRules.fewReturns(1, 20)).isFalse();
        assertThat(RewardRules.fewReturns(1, 21)).isTrue();
        assertThat(RewardRules.fewReturns(0, 19)).isFalse();
    }

    @Test
    void levelsByCompletedOrdersAndRatingForGold() {
        assertThat(RewardRules.tier(0, null)).isEqualTo(Tier.NEW);
        assertThat(RewardRules.tier(19, 5.0)).isEqualTo(Tier.NEW);
        assertThat(RewardRules.tier(20, null)).isEqualTo(Tier.SILVER);
        assertThat(RewardRules.tier(99, 5.0)).isEqualTo(Tier.SILVER);
        assertThat(RewardRules.tier(100, 4.3)).isEqualTo(Tier.GOLD);
        assertThat(RewardRules.tier(100, 4.29)).isEqualTo(Tier.SILVER);
        assertThat(RewardRules.tier(100, null)).isEqualTo(Tier.SILVER);
    }

    @Test
    void feedBoostOfLevelsAndNewBrands() {
        assertThat(RewardRules.feedBoost(Tier.NEW, false)).isEqualTo(1.0);
        assertThat(RewardRules.feedBoost(Tier.SILVER, false)).isEqualTo(1.1);
        assertThat(RewardRules.feedBoost(Tier.GOLD, false)).isEqualTo(1.2);
        assertThat(RewardRules.feedBoost(Tier.NEW, true)).isEqualTo(1.3);
        assertThat(RewardRules.feedBoost(Tier.GOLD, true)).isEqualTo(1.56);
    }

    @Test
    void aBrandIsNewForFourteenDaysAfterItsFirstPublication() {
        Instant first = Instant.parse("2026-12-01T10:00:00Z");
        assertThat(RewardRules.newBrand(first, first)).isTrue();
        assertThat(RewardRules.newBrand(first, first.plus(Duration.ofDays(14)).minusSeconds(1))).isTrue();
        assertThat(RewardRules.newBrand(first, first.plus(Duration.ofDays(14)))).isFalse();
        assertThat(RewardRules.newBrand(null, first)).isFalse();
    }

    @Test
    void weeksStartOnMondayMidnightInKyiv() {
        // Sunday 23:59 Kyiv (21:59 UTC) is still the week of Monday 7 December.
        assertThat(RewardRules.weekStart(Instant.parse("2026-12-13T21:59:00Z")))
            .isEqualTo(Instant.parse("2026-12-06T22:00:00Z"));
        // Monday 00:00 Kyiv starts the new week.
        Instant monday = Instant.parse("2026-12-13T22:00:00Z");
        assertThat(RewardRules.weekStart(monday)).isEqualTo(monday);
        assertThat(RewardRules.brandOfWeekEnd(monday)).isEqualTo(Instant.parse("2026-12-18T22:00:00Z"));
        assertThat(RewardRules.previousWeekStart(monday)).isEqualTo(Instant.parse("2026-12-06T22:00:00Z"));
        // Summer time (UTC+3): Monday 00:00 Kyiv is 21:00 UTC.
        assertThat(RewardRules.weekStart(Instant.parse("2026-07-08T12:00:00Z")))
            .isEqualTo(Instant.parse("2026-07-05T21:00:00Z"));
        assertThat(RewardRules.period(monday)).isEqualTo(LocalDate.of(2026, 12, 14));
    }

    @Test
    void howManyMoreAreMissing() {
        // 8 reviews averaging 4.0 (sum 32): 2 more for the sample, 8 five-star ones for 4.5.
        assertThat(RewardRules.favoriteMissing(8, 32)).isEqualTo(8);
        assertThat(RewardRules.favoriteMissing(10, 45)).isZero();
        assertThat(RewardRules.favoriteMissing(0, 0)).isEqualTo(10);
        // 8 of 10 in time: 10 more fast orders reach 18 of 20.
        assertThat(RewardRules.fastShippingMissing(8, 10)).isEqualTo(10);
        assertThat(RewardRules.fastShippingMissing(9, 10)).isZero();
        assertThat(RewardRules.fastShippingMissing(3, 3)).isEqualTo(7);
        assertThat(RewardRules.fastRepliesMissing(2)).isEqualTo(3);
        // 1 returned of 20: 1 more item without a return (1 of 21 < 5 %).
        assertThat(RewardRules.fewReturnsMissing(1, 20)).isEqualTo(1);
        assertThat(RewardRules.fewReturnsMissing(2, 20)).isEqualTo(21);
        assertThat(RewardRules.fewReturnsMissing(0, 5)).isEqualTo(15);
        assertThat(RewardRules.fewReturnsMissing(0, 20)).isZero();
    }
}
