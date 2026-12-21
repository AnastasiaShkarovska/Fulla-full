package ua.fulla.rewards;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.RefreshMode.AFTER_EACH_TEST_METHOD;
import static org.assertj.core.api.Assertions.assertThat;
import static ua.fulla.CheckoutTestSupport.brand;
import static ua.fulla.CheckoutTestSupport.buyer;
import static ua.fulla.rewards.RewardsTestSupport.completed;
import static ua.fulla.rewards.RewardsTestSupport.item;
import static ua.fulla.rewards.RewardsTestSupport.order;
import static ua.fulla.rewards.RewardsTestSupport.ownOrder;
import static ua.fulla.rewards.RewardsTestSupport.payment;
import static ua.fulla.rewards.RewardsTestSupport.question;
import static ua.fulla.rewards.RewardsTestSupport.returned;
import static ua.fulla.rewards.RewardsTestSupport.review;

import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import ua.fulla.ReturnsTestSupport.Delivered;
import ua.fulla.rewards.RewardRepository.RewardRow;
import ua.fulla.rewards.RewardRepository.WeekRow;
import ua.fulla.rewards.RewardViews.BadgeProgress;
import ua.fulla.rewards.RewardViews.Cabinet;
import ua.fulla.rewards.RewardsTestSupport.Item;

/**
 * The rules of ADR-0037 on the database: what counts (paid, delivered, not returned, not the
 * brand's own; verified reviews only), «Бренд тижня», the badges, the levels and their edges.
 */
@SpringBootTest(properties = "fulla.rewards.jobs-enabled=false")
@AutoConfigureEmbeddedDatabase(provider = ZONKY, refresh = AFTER_EACH_TEST_METHOD)
class RewardsFlowTest {

    /** Monday 14 December 2026, 00:00 Kyiv: the week before runs 7–14 December. */
    static final Instant MONDAY = Instant.parse("2026-12-13T22:00:00Z");
    /** Thursday of the week before, noon Kyiv. */
    static final Instant LAST_WEEK = Instant.parse("2026-12-10T10:00:00Z");

    @Autowired
    RewardService service;

    @Autowired
    RewardRepository repository;

    @Autowired
    JdbcClient jdbc;

    // ---- «Бренд тижня» -------------------------------------------------------------------

    @Test
    void theBrandWithTheMostCompletedOrdersOfLastWeekWinsForFiveDays() {
        Item lileya = item(jdbc, brand(jdbc, "Lileya"));
        Item bevza = item(jdbc, brand(jdbc, "Bevza"));
        for (int i = 0; i < 3; i++) {
            completed(jdbc, buyer(jdbc), lileya, 2, LAST_WEEK);
        }
        for (int i = 0; i < 2; i++) {
            completed(jdbc, buyer(jdbc), bevza, 5, LAST_WEEK);
        }

        WeekRow week = service.chooseBrandOfWeek(MONDAY.plusSeconds(5)).orElseThrow();

        assertThat(week.brandId()).isEqualTo(lileya.brandId());
        assertThat(week.completedOrders()).isEqualTo(3);
        assertThat(week.items()).isEqualTo(6);
        assertThat(week.startsAt()).isEqualTo(MONDAY);
        assertThat(week.endsAt()).isEqualTo(Instant.parse("2026-12-18T22:00:00Z"));
        assertThat(service.publicRewards(MONDAY.plus(Duration.ofDays(4))).brandOfWeek().brandName())
            .isEqualTo("Lileya");
        // Saturday 00:00 Kyiv: the 5 days are over.
        assertThat(service.publicRewards(Instant.parse("2026-12-18T22:00:00Z")).brandOfWeek()).isNull();
    }

    @Test
    void lessThanFiveItemsNeverWins() {
        Item lileya = item(jdbc, brand(jdbc, "Lileya"));
        for (int i = 0; i < 4; i++) {
            completed(jdbc, buyer(jdbc), lileya, 1, LAST_WEEK);
        }
        assertThat(service.chooseBrandOfWeek(MONDAY)).isEmpty();

        completed(jdbc, buyer(jdbc), lileya, 1, LAST_WEEK);
        assertThat(service.chooseBrandOfWeek(MONDAY)).map(WeekRow::brandId).contains(lileya.brandId());
    }

    @Test
    void aTieGoesToTheBiggerSumThenToMoreReviews() {
        Item lileya = item(jdbc, brand(jdbc, "Lileya"));
        Item bevza = item(jdbc, brand(jdbc, "Bevza"));
        completed(jdbc, buyer(jdbc), lileya, 3, LAST_WEEK);
        completed(jdbc, buyer(jdbc), lileya, 3, LAST_WEEK);
        completed(jdbc, buyer(jdbc), bevza, 3, LAST_WEEK);
        completed(jdbc, buyer(jdbc), bevza, 4, LAST_WEEK);
        assertThat(service.chooseBrandOfWeek(MONDAY)).map(WeekRow::brandId).contains(bevza.brandId());
    }

    @Test
    void aTieOfOrdersAndSumGoesToMoreReviewsOfTheWeek() {
        Item lileya = item(jdbc, brand(jdbc, "Lileya"));
        Item bevza = item(jdbc, brand(jdbc, "Bevza"));
        UUID sofia = buyer(jdbc);
        completed(jdbc, buyer(jdbc), lileya, 3, LAST_WEEK);
        completed(jdbc, buyer(jdbc), lileya, 3, LAST_WEEK);
        completed(jdbc, sofia, bevza, 3, LAST_WEEK);
        completed(jdbc, buyer(jdbc), bevza, 3, LAST_WEEK);
        review(jdbc, bevza.productId(), sofia, 5, LAST_WEEK.plus(Duration.ofDays(1)));
        assertThat(service.chooseBrandOfWeek(MONDAY)).map(WeekRow::brandId).contains(bevza.brandId());
    }

    @Test
    void lastWeeksWinnerCantWinTwoWeeksInARow() {
        Item lileya = item(jdbc, brand(jdbc, "Lileya"));
        Item bevza = item(jdbc, brand(jdbc, "Bevza"));
        for (int i = 0; i < 3; i++) {
            completed(jdbc, buyer(jdbc), lileya, 2, LAST_WEEK);
            completed(jdbc, buyer(jdbc), lileya, 2, LAST_WEEK.plus(Duration.ofDays(7)));
        }
        completed(jdbc, buyer(jdbc), bevza, 5, LAST_WEEK.plus(Duration.ofDays(7)));

        assertThat(service.chooseBrandOfWeek(MONDAY)).map(WeekRow::brandId).contains(lileya.brandId());
        Instant nextMonday = MONDAY.plus(Duration.ofDays(7));
        assertThat(service.chooseBrandOfWeek(nextMonday)).map(WeekRow::brandId).contains(bevza.brandId());
    }

    @Test
    void aSecondRunOfTheSameWeekChangesNothing() {
        Item lileya = item(jdbc, brand(jdbc, "Lileya"));
        completed(jdbc, buyer(jdbc), lileya, 5, LAST_WEEK);
        Optional<WeekRow> first = service.chooseBrandOfWeek(MONDAY);
        Item bevza = item(jdbc, brand(jdbc, "Bevza"));
        completed(jdbc, buyer(jdbc), bevza, 9, LAST_WEEK);
        completed(jdbc, buyer(jdbc), bevza, 9, LAST_WEEK);

        assertThat(service.chooseBrandOfWeek(MONDAY.plus(Duration.ofHours(3)))).isEqualTo(first);
        assertThat(jdbc.sql("SELECT count(*) FROM brand_of_week").query(Integer.class).single()).isEqualTo(1);
    }

    @Test
    void cancelledUnpaidReturnedAndOwnOrdersDontCountForTheWeek() {
        Item cheat = item(jdbc, brand(jdbc, "Cheat"));
        Item honest = item(jdbc, brand(jdbc, "Honest"));
        // Cheat: many orders, none of which counts.
        UUID buyer = buyer(jdbc);
        for (int i = 0; i < 3; i++) {
            ownOrder(jdbc, completed(jdbc, buyer(jdbc), cheat, 5, LAST_WEEK), cheat.brandId());
        }
        Delivered returnedOrder = completed(jdbc, buyer, cheat, 5, LAST_WEEK);
        returned(jdbc, returnedOrder, buyer, cheat.brandId(), 1, "requested");
        payment(jdbc, completed(jdbc, buyer(jdbc), cheat, 5, LAST_WEEK), "refunded");
        order(jdbc, buyer(jdbc), cheat, "cancelled", "card", 5, LAST_WEEK, null);
        order(jdbc, buyer(jdbc), cheat, "shipped", "card", 5, LAST_WEEK.minus(Duration.ofDays(1)), Duration.ofDays(1));
        // Honest: one completed order of 5 items.
        completed(jdbc, buyer(jdbc), honest, 5, LAST_WEEK);

        assertThat(service.chooseBrandOfWeek(MONDAY)).map(WeekRow::brandId).contains(honest.brandId());
    }

    @Test
    void anOrderFromTheBrandsOwnBuyerAccountDoesntCount() {
        UUID cheatId = brand(jdbc, "Cheat");
        Item cheat = item(jdbc, cheatId);
        UUID self = buyer(jdbc);
        jdbc.sql("UPDATE buyer_accounts SET email = (SELECT email FROM brand_accounts WHERE id = :b) WHERE id = :id")
            .param("b", cheatId).param("id", self).update();
        completed(jdbc, self, cheat, 9, LAST_WEEK);
        assertThat(service.chooseBrandOfWeek(MONDAY)).isEmpty();
    }

    @Test
    void aRejectedReturnStillCounts() {
        Item lileya = item(jdbc, brand(jdbc, "Lileya"));
        UUID buyer = buyer(jdbc);
        Delivered d = completed(jdbc, buyer, lileya, 5, LAST_WEEK);
        returned(jdbc, d, buyer, lileya.brandId(), 1, "cancelled");
        assertThat(service.chooseBrandOfWeek(MONDAY)).map(WeekRow::brandId).contains(lileya.brandId());
    }

    // ---- badges --------------------------------------------------------------------------

    @Test
    void buyersFavoriteCountsOnlyReviewsOfRealBuyers() {
        Instant now = Instant.now();
        Item lileya = item(jdbc, brand(jdbc, "Lileya"));
        for (int i = 0; i < 9; i++) {
            UUID buyer = buyer(jdbc);
            completed(jdbc, buyer, lileya, 1, now.minus(Duration.ofDays(200)));
            review(jdbc, lileya.productId(), buyer, i % 2 == 0 ? 5 : 4, now.minus(Duration.ofDays(1)));
        }
        // A review from someone who never bought it, and one whose order was returned: neither counts.
        review(jdbc, lileya.productId(), buyer(jdbc), 5, now.minus(Duration.ofDays(1)));
        UUID returner = buyer(jdbc);
        Delivered back = completed(jdbc, returner, lileya, 1, now.minus(Duration.ofDays(20)));
        returned(jdbc, back, returner, lileya.brandId(), 1, "refunded");
        review(jdbc, lileya.productId(), returner, 5, now.minus(Duration.ofDays(1)));

        service.recalculate(now);
        RewardRow row = repository.latest(lileya.brandId()).orElseThrow();
        assertThat(row.verifiedReviews()).isEqualTo(9);
        assertThat(row.badges()).doesNotContain(Badge.BUYERS_FAVORITE);

        // The 10th real buyer: 5+4+5+4+5+4+5+4+5+5 = 46 → 4.6.
        UUID tenth = buyer(jdbc);
        completed(jdbc, tenth, lileya, 1, now.minus(Duration.ofDays(5)));
        review(jdbc, lileya.productId(), tenth, 5, now.minus(Duration.ofHours(1)));
        service.recalculate(now);
        row = repository.latest(lileya.brandId()).orElseThrow();
        assertThat(row.verifiedReviews()).isEqualTo(10);
        assertThat(row.ratingAverage()).isEqualTo(4.6);
        assertThat(row.badges()).contains(Badge.BUYERS_FAVORITE);
    }

    @Test
    void fastShippingNeedsNinetyPercentWithinTwoDays() {
        Instant now = Instant.now();
        Item lileya = item(jdbc, brand(jdbc, "Lileya"));
        for (int i = 0; i < 9; i++) {
            order(jdbc, buyer(jdbc), lileya, "delivered", "card", 1, now.minus(Duration.ofDays(10)),
                Duration.ofDays(2));
        }
        // The 10th: shipped after 2 days and a minute.
        order(jdbc, buyer(jdbc), lileya, "delivered", "cod", 1, now.minus(Duration.ofDays(10)),
            Duration.ofDays(2).plusMinutes(1));
        // Not counted: cancelled, unpaid, older than 30 days, unshipped but younger than 2 days.
        order(jdbc, buyer(jdbc), lileya, "cancelled", "card", 1, now.minus(Duration.ofDays(5)), null);
        Delivered pending = order(jdbc, buyer(jdbc), lileya, "new", "card", 1, now.minus(Duration.ofDays(5)), null);
        payment(jdbc, pending, "pending");
        order(jdbc, buyer(jdbc), lileya, "delivered", "card", 1, now.minus(Duration.ofDays(31)), Duration.ofDays(9));
        order(jdbc, buyer(jdbc), lileya, "new", "card", 1, now.minus(Duration.ofDays(1)), null);

        service.recalculate(now);
        RewardRow row = repository.latest(lileya.brandId()).orElseThrow();
        assertThat(row.shippingSample()).isEqualTo(10);
        assertThat(row.shippedFast()).isEqualTo(9);
        assertThat(row.badges()).contains(Badge.FAST_SHIPPING);

        // An order not shipped after 3 days counts as slow: 9 of 11 < 90 %.
        order(jdbc, buyer(jdbc), lileya, "confirmed", "card", 1, now.minus(Duration.ofDays(3)), null);
        service.recalculate(now);
        row = repository.latest(lileya.brandId()).orElseThrow();
        assertThat(row.shippingSample()).isEqualTo(11);
        assertThat(row.badges()).doesNotContain(Badge.FAST_SHIPPING);
    }

    @Test
    void fastRepliesNeedsAMedianBelowTwentyFourHours() {
        Instant now = Instant.now();
        Item lileya = item(jdbc, brand(jdbc, "Lileya"));
        question(jdbc, lileya, buyer(jdbc), now.minus(Duration.ofDays(10)), Duration.ofHours(1));
        question(jdbc, lileya, buyer(jdbc), now.minus(Duration.ofDays(10)), Duration.ofHours(2));
        question(jdbc, lileya, buyer(jdbc), now.minus(Duration.ofDays(10)), Duration.ofHours(24));
        question(jdbc, lileya, buyer(jdbc), now.minus(Duration.ofDays(10)), Duration.ofHours(30));
        service.recalculate(now);
        assertThat(repository.latest(lileya.brandId()).orElseThrow().badges()).doesNotContain(Badge.FAST_REPLIES);

        // The 5th: median of 1, 2, 23, 24, 30 h is 23 h.
        question(jdbc, lileya, buyer(jdbc), now.minus(Duration.ofDays(10)), Duration.ofHours(23));
        service.recalculate(now);
        RewardRow row = repository.latest(lileya.brandId()).orElseThrow();
        assertThat(row.replySample()).isEqualTo(5);
        assertThat(row.replyMedianHours()).isEqualTo(23.0);
        assertThat(row.badges()).contains(Badge.FAST_REPLIES);

        // An unanswered question of 5 days and another of 25 h: median 24 h → not below 24.
        question(jdbc, lileya, buyer(jdbc), now.minus(Duration.ofDays(5)), null);
        question(jdbc, lileya, buyer(jdbc), now.minus(Duration.ofDays(6)), Duration.ofHours(25));
        service.recalculate(now);
        row = repository.latest(lileya.brandId()).orElseThrow();
        assertThat(row.replyMedianHours()).isEqualTo(24.0);
        assertThat(row.badges()).doesNotContain(Badge.FAST_REPLIES);
    }

    @Test
    void fewReturnsNeedsBelowFivePercentOfTwentyItems() {
        Instant now = Instant.now();
        Item lileya = item(jdbc, brand(jdbc, "Lileya"));
        UUID buyer = buyer(jdbc);
        Delivered first = completed(jdbc, buyer, lileya, 10, now.minus(Duration.ofDays(30)));
        completed(jdbc, buyer(jdbc), lileya, 10, now.minus(Duration.ofDays(30)));
        returned(jdbc, first, buyer, lileya.brandId(), 1, "received");

        service.recalculate(now);
        RewardRow row = repository.latest(lileya.brandId()).orElseThrow();
        assertThat(row.soldItems90d()).isEqualTo(20);
        assertThat(row.returnedItems90d()).isEqualTo(1);
        assertThat(row.badges()).doesNotContain(Badge.FEW_RETURNS);

        completed(jdbc, buyer(jdbc), lileya, 1, now.minus(Duration.ofDays(1)));
        service.recalculate(now);
        assertThat(repository.latest(lileya.brandId()).orElseThrow().badges()).contains(Badge.FEW_RETURNS);
    }

    // ---- levels and boosts ---------------------------------------------------------------

    @Test
    void twentyCompletedOrdersOfNinetyDaysMakeSilver() {
        Instant now = Instant.now();
        Item lileya = item(jdbc, brand(jdbc, "Lileya"));
        for (int i = 0; i < 19; i++) {
            completed(jdbc, buyer(jdbc), lileya, 1, now.minus(Duration.ofDays(80)));
        }
        completed(jdbc, buyer(jdbc), lileya, 1, now.minus(Duration.ofDays(91)));
        service.recalculate(now);
        assertThat(repository.latest(lileya.brandId()).orElseThrow().tier()).isEqualTo(Tier.NEW);
        Cabinet cabinet = service.cabinet(lileya.brandId(), now);
        assertThat(cabinet.nextTier().tier()).isEqualTo(Tier.SILVER);
        assertThat(cabinet.nextTier().ordersMissing()).isEqualTo(1);

        completed(jdbc, buyer(jdbc), lileya, 1, now.minus(Duration.ofDays(1)));
        service.recalculate(now);
        assertThat(repository.latest(lileya.brandId()).orElseThrow().tier()).isEqualTo(Tier.SILVER);
        cabinet = service.cabinet(lileya.brandId(), now);
        assertThat(cabinet.feedBoost()).isEqualTo(1.1);
        assertThat(cabinet.nextTier().tier()).isEqualTo(Tier.GOLD);
        assertThat(cabinet.nextTier().ordersMissing()).isEqualTo(80);
        assertThat(cabinet.nextTier().ratingNeeded()).isEqualTo(4.3);
    }

    @Test
    void aNewBrandIsBoostedForFourteenDaysAfterItsFirstPublication() {
        // Postgres keeps microseconds; on Linux Instant.now() has nanoseconds, which would round
        // "exactly 14 days ago" to a moment just after it and keep "Old" new.
        Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        Item fresh = item(jdbc, brand(jdbc, "Fresh"));
        Item old = item(jdbc, brand(jdbc, "Old"));
        jdbc.sql("UPDATE products SET first_published_at = :t WHERE id = :id")
            .param("t", RewardsTestSupport.ts(now.minus(Duration.ofDays(3)))).param("id", fresh.productId()).update();
        jdbc.sql("UPDATE products SET first_published_at = :t WHERE id = :id")
            .param("t", RewardsTestSupport.ts(now.minus(Duration.ofDays(14)))).param("id", old.productId()).update();

        var brands = service.publicRewards(now).brands();
        assertThat(brands).singleElement().satisfies(b -> {
            assertThat(b.brandName()).isEqualTo("Fresh");
            assertThat(b.newBrand()).isTrue();
            assertThat(b.feedBoost()).isEqualTo(1.3);
            assertThat(b.tier()).isEqualTo(Tier.NEW);
        });
    }

    // ---- the cabinet's progress ----------------------------------------------------------

    @Test
    void theCabinetSaysHowMuchIsMissing() {
        Instant now = Instant.now();
        Instant weekStart = RewardRules.weekStart(now);
        Item lileya = item(jdbc, brand(jdbc, "Lileya"));
        Item bevza = item(jdbc, brand(jdbc, "Bevza"));
        Instant thisWeek = weekStart.plusSeconds(60).isBefore(now) ? weekStart.plusSeconds(60) : now.minusSeconds(1);
        // This week: Lileya 1 order of 2 items; Bevza (the leader) 3 orders.
        Delivered mine = completed(jdbc, buyer(jdbc), lileya, 2, thisWeek);
        for (int i = 0; i < 3; i++) {
            completed(jdbc, buyer(jdbc), bevza, 1, thisWeek);
        }
        UUID reviewer = buyer(jdbc);
        completed(jdbc, reviewer, lileya, 1, now.minus(Duration.ofDays(40)));
        review(jdbc, lileya.productId(), reviewer, 4, now.minus(Duration.ofDays(30)));

        Cabinet cabinet = service.cabinet(lileya.brandId(), now);
        assertThat(cabinet.tier()).isEqualTo(Tier.NEW);
        assertThat(cabinet.brandOfWeek().orders()).isEqualTo(1);
        assertThat(cabinet.brandOfWeek().items()).isEqualTo(2);
        assertThat(cabinet.brandOfWeek().leaderOrders()).isEqualTo(3);
        assertThat(cabinet.brandOfWeek().ordersMissing()).isEqualTo(3);
        assertThat(cabinet.brandOfWeek().itemsMissing()).isEqualTo(3);
        assertThat(cabinet.brandOfWeek().eligible()).isTrue();
        BadgeProgress favorite = cabinet.badges().stream()
            .filter(b -> b.badge() == Badge.BUYERS_FAVORITE).findFirst().orElseThrow();
        assertThat(favorite.sample()).isEqualTo(1);
        assertThat(favorite.value()).isEqualTo(4.0);
        // 1 review of 4: 9 more for the sample; 1 five-star one would give 4.5 — the sample wins.
        assertThat(favorite.missing()).isEqualTo(9);
        assertThat(mine).isNotNull();
    }
}
