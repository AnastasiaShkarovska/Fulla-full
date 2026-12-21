package ua.fulla.rewards;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Request and response records of the rewards API (ADR-0037). */
final class RewardViews {

    private RewardViews() {}

    // ---- GET /api/rewards (public) --------------------------------------------------------

    record PublicRewards(BrandOfWeek brandOfWeek, List<PublicBrand> brands) {}

    record BrandOfWeek(String brandName, Instant startsAt, Instant endsAt) {}

    /** A brand with something to show: a level above NEW, a badge, or the new-brand boost. */
    record PublicBrand(String brandName, Tier tier, List<Badge> badges, double feedBoost, boolean newBrand) {}

    // ---- GET /api/cabinet/rewards (the brand) ---------------------------------------------

    record Cabinet(
            Tier tier,
            double feedBoost,
            @JsonInclude(JsonInclude.Include.NON_NULL) Instant newBrandUntil,
            @JsonInclude(JsonInclude.Include.NON_NULL) NextTier nextTier,
            List<BadgeProgress> badges,
            WeekProgress brandOfWeek,
            List<WeekWin> history,
            @JsonInclude(JsonInclude.Include.NON_NULL) LocalDate period) {}

    /** One of the brand's weeks as «Бренд тижня» (newest first); {@code revoked} if removed. */
    record WeekWin(Instant startsAt, Instant endsAt, boolean revoked) {}

    /**
     * The next level: completed orders of the last 90 days now and needed, and for GOLD the
     * verified-review average needed (and the current one; null without reviews).
     */
    record NextTier(Tier tier, int orders, int ordersNeeded, int ordersMissing,
            @JsonInclude(JsonInclude.Include.NON_NULL) Double ratingNeeded,
            @JsonInclude(JsonInclude.Include.NON_NULL) Double rating) {}

    /**
     * One badge: {@code value} the brand's number (rating, share, median hours; null without a
     * sample), {@code target} the rule's, {@code sample} / {@code minSample} what it is counted
     * on, {@code missing} how many more reviews / orders / questions / items are needed (0 when
     * earned). {@code revoked}: removed by the administrator (with {@code revokedUntil}).
     */
    record BadgeProgress(Badge badge, boolean earned, boolean revoked,
            @JsonInclude(JsonInclude.Include.NON_NULL) Instant revokedUntil,
            @JsonInclude(JsonInclude.Include.NON_NULL) Double value, double target, int sample, int minSample,
            int missing) {}

    /**
     * «Бренд тижня» of the week so far: the brand's completed orders and items since Monday,
     * today's leader's orders (another brand), what is missing to lead and to reach the items
     * minimum; {@code eligible} false for last week's winner or a barred brand; {@code current}
     * true while it is the «Бренд тижня» now.
     */
    record WeekProgress(boolean current, boolean eligible, int orders, int items, int leaderOrders,
            int ordersMissing, int itemsMissing, int minItems, Instant weekEndsAt) {}

    // ---- /api/admin/rewards ---------------------------------------------------------------

    record AdminRewards(@JsonInclude(JsonInclude.Include.NON_NULL) AdminWeek brandOfWeek, List<AdminBrand> brands) {}

    record AdminWeek(UUID brandId, String brandName, Instant startsAt, Instant endsAt, int completedOrders, int items,
            int amountUah, int reviews) {}

    record AdminBrand(UUID brandId, String brandName,
            @JsonInclude(JsonInclude.Include.NON_NULL) LocalDate period, Tier tier, List<Badge> badges,
            double feedBoost, Numbers numbers, List<AdminRevocation> revocations) {}

    record Numbers(int completedOrders90d, int verifiedReviews, Double ratingAverage, int shippedFast,
            int shippingSample, Double replyMedianHours, int replySample, int returnedItems90d, int soldItems90d) {}

    record AdminRevocation(Reward reward, String reason, Instant createdAt, Instant until) {}

    /** {@code reward}: a badge, TIER or BRAND_OF_WEEK; {@code reason} 1–500 characters. */
    record RevokeRequest(String reward, String reason) {}
}
