package ua.fulla.rewards;

import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;

/**
 * Every number of the brand rewards (ADR-0037), and the pure checks of them. Change a rule here
 * (and in the ADR); nothing else holds these numbers.
 */
public final class RewardRules {

    private RewardRules() {}

    /** Weeks and days are Kyiv's. */
    public static final ZoneId ZONE = ZoneId.of("Europe/Kyiv");

    // «Бренд тижня»
    /** How long the winner stays on the hero carousel, from Monday 00:00. */
    public static final Duration BRAND_OF_WEEK_LENGTH = Duration.ofDays(5);
    /** At least this many items in the week's completed orders. */
    public static final int BRAND_OF_WEEK_MIN_ITEMS = 5;

    // «Улюблений бренд покупців»
    public static final int FAVORITE_MIN_REVIEWS = 10;
    public static final double FAVORITE_MIN_RATING = 4.5;

    // «Швидка відправка»
    public static final int FAST_SHIPPING_WINDOW_DAYS = 30;
    public static final int FAST_SHIPPING_MAX_DAYS = 2;
    public static final double FAST_SHIPPING_MIN_SHARE = 0.90;
    public static final int FAST_SHIPPING_MIN_ORDERS = 10;

    // «Швидко відповідає»
    public static final int FAST_REPLIES_WINDOW_DAYS = 30;
    /** The median answer must be strictly below this. */
    public static final double FAST_REPLIES_MAX_MEDIAN_HOURS = 24;
    public static final int FAST_REPLIES_MIN_QUESTIONS = 5;

    // «Мало повернень»
    public static final int FEW_RETURNS_WINDOW_DAYS = 90;
    /** The share of returned items must be strictly below this. */
    public static final double FEW_RETURNS_MAX_SHARE = 0.05;
    public static final int FEW_RETURNS_MIN_ITEMS = 20;

    // Levels
    public static final int TIER_WINDOW_DAYS = 90;
    public static final int SILVER_MIN_ORDERS = 20;
    public static final int GOLD_MIN_ORDERS = 100;
    public static final double GOLD_MIN_RATING = 4.3;
    public static final double BOOST_NEW = 1.0;
    public static final double BOOST_SILVER = 1.1;
    public static final double BOOST_GOLD = 1.2;

    // New brand
    public static final int NEW_BRAND_DAYS = 14;
    public static final double NEW_BRAND_BOOST = 1.3;

    /** A manual removal by the administrator lasts this long. */
    public static final Duration REVOCATION_LENGTH = Duration.ofDays(30);

    /** A tiny tolerance for shares and averages computed in floating point. */
    private static final double EPSILON = 1e-9;

    // ---- the checks ----------------------------------------------------------------------

    public static boolean buyersFavorite(int reviews, Double average) {
        return reviews >= FAVORITE_MIN_REVIEWS && average != null && average + EPSILON >= FAVORITE_MIN_RATING;
    }

    public static boolean fastShipping(int fast, int orders) {
        return orders >= FAST_SHIPPING_MIN_ORDERS && fast + EPSILON >= FAST_SHIPPING_MIN_SHARE * orders;
    }

    public static boolean fastReplies(int questions, Double medianHours) {
        return questions >= FAST_REPLIES_MIN_QUESTIONS && medianHours != null
            && medianHours < FAST_REPLIES_MAX_MEDIAN_HOURS;
    }

    public static boolean fewReturns(int returned, int sold) {
        return sold >= FEW_RETURNS_MIN_ITEMS && returned < FEW_RETURNS_MAX_SHARE * sold - EPSILON;
    }

    public static Tier tier(int completedOrders, Double rating) {
        if (completedOrders >= GOLD_MIN_ORDERS && rating != null && rating + EPSILON >= GOLD_MIN_RATING) {
            return Tier.GOLD;
        }
        return completedOrders >= SILVER_MIN_ORDERS ? Tier.SILVER : Tier.NEW;
    }

    public static double tierBoost(Tier tier) {
        return switch (tier) {
            case NEW -> BOOST_NEW;
            case SILVER -> BOOST_SILVER;
            case GOLD -> BOOST_GOLD;
        };
    }

    /** New for NEW_BRAND_DAYS after its first publication (exactly then it no longer is). */
    public static boolean newBrand(Instant firstPublishedAt, Instant now) {
        return firstPublishedAt != null && now.isBefore(newBrandUntil(firstPublishedAt));
    }

    public static Instant newBrandUntil(Instant firstPublishedAt) {
        return firstPublishedAt == null ? null : firstPublishedAt.plus(Duration.ofDays(NEW_BRAND_DAYS));
    }

    /** The feed multiplier: the level's, ×1.3 while the brand is new; rounded to 2 decimals. */
    public static double feedBoost(Tier tier, boolean newBrand) {
        double boost = tierBoost(tier) * (newBrand ? NEW_BRAND_BOOST : 1.0);
        return Math.round(boost * 100) / 100.0;
    }

    /** Monday 00:00 Kyiv of the week `now` is in. */
    public static Instant weekStart(Instant now) {
        LocalDate monday = now.atZone(ZONE).toLocalDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        return monday.atStartOfDay(ZONE).toInstant();
    }

    /** The Monday a week before. */
    public static Instant previousWeekStart(Instant weekStart) {
        return weekStart.atZone(ZONE).minusWeeks(1).toInstant();
    }

    public static Instant brandOfWeekEnd(Instant weekStart) {
        return weekStart.atZone(ZONE).plus(BRAND_OF_WEEK_LENGTH).toInstant();
    }

    /** The Kyiv day of a snapshot. */
    public static LocalDate period(Instant now) {
        return now.atZone(ZONE).toLocalDate();
    }

    // ---- how many more -------------------------------------------------------------------

    /** 5-star reviews (and reviews at all) still needed for «Улюблений бренд покупців». */
    public static int favoriteMissing(int reviews, int ratingSum) {
        int sample = Math.max(0, FAVORITE_MIN_REVIEWS - reviews);
        // (sum + 5n) / (count + n) ≥ min  ⇔  n ≥ (min·count − sum) / (5 − min)
        int forRating = (int) Math.ceil((FAVORITE_MIN_RATING * reviews - ratingSum) / (5 - FAVORITE_MIN_RATING)
            - EPSILON);
        return Math.max(sample, Math.max(0, forRating));
    }

    /** Orders shipped within 2 days still needed for «Швидка відправка». */
    public static int fastShippingMissing(int fast, int orders) {
        int sample = Math.max(0, FAST_SHIPPING_MIN_ORDERS - orders);
        // (fast + n) ≥ share·(orders + n)  ⇔  n ≥ (share·orders − fast) / (1 − share)
        int forShare = (int) Math.ceil((FAST_SHIPPING_MIN_SHARE * orders - fast) / (1 - FAST_SHIPPING_MIN_SHARE)
            - EPSILON);
        // Every order it adds is one of the sample too.
        return Math.max(sample, Math.max(0, forShare));
    }

    /** Questions still needed for «Швидко відповідає» (the median itself has no count). */
    public static int fastRepliesMissing(int questions) {
        return Math.max(0, FAST_REPLIES_MIN_QUESTIONS - questions);
    }

    /** Items sold without a return still needed for «Мало повернень». */
    public static int fewReturnsMissing(int returned, int sold) {
        int sample = Math.max(0, FEW_RETURNS_MIN_ITEMS - sold);
        // returned < share·(sold + n)  ⇔  n > returned / share − sold
        int forShare = (int) Math.floor(returned / FEW_RETURNS_MAX_SHARE - sold + EPSILON) + 1;
        if (returned == 0) {
            forShare = 0;
        }
        return Math.max(sample, Math.max(0, forShare));
    }

    /** The level after `tier`, or null at GOLD. */
    public static Tier next(Tier tier) {
        return switch (tier) {
            case NEW -> Tier.SILVER;
            case SILVER -> Tier.GOLD;
            case GOLD -> null;
        };
    }

    public static int minOrders(Tier tier) {
        return switch (tier) {
            case NEW -> 0;
            case SILVER -> SILVER_MIN_ORDERS;
            case GOLD -> GOLD_MIN_ORDERS;
        };
    }
}
