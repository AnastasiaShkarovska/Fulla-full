package ua.fulla.rewards;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;
import ua.fulla.rewards.RewardRepository.BrandRow;
import ua.fulla.rewards.RewardRepository.Completed;
import ua.fulla.rewards.RewardRepository.Replies;
import ua.fulla.rewards.RewardRepository.Returns;
import ua.fulla.rewards.RewardRepository.Reviews;
import ua.fulla.rewards.RewardRepository.Revocation;
import ua.fulla.rewards.RewardRepository.RewardRow;
import ua.fulla.rewards.RewardRepository.Shipping;
import ua.fulla.rewards.RewardRepository.Snapshot;
import ua.fulla.rewards.RewardRepository.WeekRow;
import ua.fulla.rewards.RewardViews.AdminBrand;
import ua.fulla.rewards.RewardViews.AdminRevocation;
import ua.fulla.rewards.RewardViews.AdminRewards;
import ua.fulla.rewards.RewardViews.AdminWeek;
import ua.fulla.rewards.RewardViews.BadgeProgress;
import ua.fulla.rewards.RewardViews.BrandOfWeek;
import ua.fulla.rewards.RewardViews.Cabinet;
import ua.fulla.rewards.RewardViews.NextTier;
import ua.fulla.rewards.RewardViews.Numbers;
import ua.fulla.rewards.RewardViews.PublicBrand;
import ua.fulla.rewards.RewardViews.PublicRewards;
import ua.fulla.rewards.RewardViews.RevokeRequest;
import ua.fulla.rewards.RewardViews.WeekProgress;

/**
 * Brand rewards (ADR-0037): the daily snapshot, «Бренд тижня», the public list, the brand's
 * progress and the administrator's removals. Every number comes from {@link RewardRules}; what
 * counts (anti-fraud) is in {@link RewardRepository}. Every method takes {@code now} so that the
 * rules can be tested at their edges.
 */
@Service
class RewardService {

    private static final Logger log = LoggerFactory.getLogger(RewardService.class);
    private static final int MAX_REASON = 500;
    /** «Бренд тижня» weeks listed in the cabinet's history. */
    static final int HISTORY_LIMIT = 20;

    private final RewardRepository repository;

    RewardService(RewardRepository repository) {
        this.repository = repository;
    }

    // ---- the daily snapshot --------------------------------------------------------------

    /** Counts every brand's level and badges for the Kyiv day of `now` (again, if run twice). */
    @Transactional
    int recalculate(Instant now) {
        Map<UUID, Snapshot> numbers = numbers(now);
        Map<UUID, List<Revocation>> revocations = repository.activeRevocations(now);
        List<BrandRow> brands = repository.brands();
        for (BrandRow brand : brands) {
            Snapshot snapshot = numbers.get(brand.id());
            Set<Reward> removed = removed(revocations.get(brand.id()));
            Tier tier = removed.contains(Reward.TIER) ? Tier.NEW : tier(snapshot);
            List<Badge> badges = badges(snapshot).stream().filter(b -> !removed.contains(Reward.of(b))).toList();
            repository.upsert(brand.id(), RewardRules.period(now), tier, badges, snapshot, now);
        }
        log.info("Brand rewards recounted for {} brands ({})", brands.size(), RewardRules.period(now));
        return brands.size();
    }

    /** The live numbers of every brand (a brand without any gets zeros). */
    private Map<UUID, Snapshot> numbers(Instant now) {
        Map<UUID, Completed> completed = repository.completedOrders(
            now.minus(Duration.ofDays(RewardRules.TIER_WINDOW_DAYS)), now);
        Map<UUID, Reviews> reviews = repository.verifiedReviews(Instant.EPOCH, now);
        Map<UUID, Shipping> shipping = repository.shipping(now, RewardRules.FAST_SHIPPING_WINDOW_DAYS,
            RewardRules.FAST_SHIPPING_MAX_DAYS);
        Map<UUID, Replies> replies = repository.replies(now, RewardRules.FAST_REPLIES_WINDOW_DAYS);
        Map<UUID, Returns> returns = repository.returns(now, RewardRules.FEW_RETURNS_WINDOW_DAYS);
        Map<UUID, Snapshot> result = new LinkedHashMap<>();
        for (BrandRow brand : repository.brands()) {
            UUID id = brand.id();
            result.put(id, new Snapshot(
                completed.getOrDefault(id, new Completed(0, 0, 0)).orders(),
                reviews.getOrDefault(id, new Reviews(0, 0)),
                shipping.getOrDefault(id, new Shipping(0, 0)),
                replies.getOrDefault(id, new Replies(0, null)),
                returns.getOrDefault(id, new Returns(0, 0))));
        }
        return result;
    }

    private static Tier tier(Snapshot s) {
        return RewardRules.tier(s.completedOrders90d(), s.reviews().average());
    }

    private static List<Badge> badges(Snapshot s) {
        List<Badge> badges = new ArrayList<>();
        if (RewardRules.buyersFavorite(s.reviews().count(), s.reviews().average())) {
            badges.add(Badge.BUYERS_FAVORITE);
        }
        if (RewardRules.fastShipping(s.shipping().fast(), s.shipping().orders())) {
            badges.add(Badge.FAST_SHIPPING);
        }
        if (RewardRules.fastReplies(s.replies().questions(), s.replies().medianHours())) {
            badges.add(Badge.FAST_REPLIES);
        }
        if (RewardRules.fewReturns(s.returns().returned(), s.returns().sold())) {
            badges.add(Badge.FEW_RETURNS);
        }
        return badges;
    }

    private static Set<Reward> removed(List<Revocation> revocations) {
        Set<Reward> removed = EnumSet.noneOf(Reward.class);
        if (revocations != null) {
            revocations.forEach(r -> removed.add(r.reward()));
        }
        return removed;
    }

    /** At startup: has the Kyiv day of `now` been counted yet? */
    boolean counted(Instant now) {
        return repository.hasSnapshot(RewardRules.period(now));
    }

    // ---- «Бренд тижня» -------------------------------------------------------------------

    /**
     * Chooses the «Бренд тижня» of the week `now` is in, from the completed orders of the week
     * before; once per week (a second call changes nothing). Empty when nobody qualifies.
     */
    @Transactional
    Optional<WeekRow> chooseBrandOfWeek(Instant now) {
        Instant start = RewardRules.weekStart(now);
        Optional<WeekRow> existing = repository.week(start);
        if (existing.isPresent()) {
            return existing;
        }
        Instant previous = RewardRules.previousWeekStart(start);
        Map<UUID, Completed> week = repository.completedOrders(previous, start);
        Map<UUID, Reviews> reviews = repository.verifiedReviews(previous, start);
        Set<UUID> barred = barredFromWeek(start, now);
        Set<UUID> named = repository.brands().stream().map(BrandRow::id).collect(Collectors.toSet());
        Optional<UUID> winner = week.entrySet().stream()
            .filter(e -> named.contains(e.getKey()) && !barred.contains(e.getKey()))
            .filter(e -> e.getValue().items() >= RewardRules.BRAND_OF_WEEK_MIN_ITEMS)
            .sorted(weekOrder(reviews))
            .map(Map.Entry::getKey)
            .findFirst();
        if (winner.isEmpty()) {
            log.info("No «Бренд тижня» for the week of {}", start);
            return Optional.empty();
        }
        UUID id = winner.get();
        repository.insertWeek(id, start, RewardRules.brandOfWeekEnd(start), week.get(id),
            reviews.getOrDefault(id, new Reviews(0, 0)).count());
        return repository.week(start);
    }

    /** More completed orders, then the bigger paid sum, then more reviews, then the ID (stable). */
    private static Comparator<Map.Entry<UUID, Completed>> weekOrder(Map<UUID, Reviews> reviews) {
        return Comparator.<Map.Entry<UUID, Completed>>comparingInt(e -> -e.getValue().orders())
            .thenComparingInt(e -> -e.getValue().amountUah())
            .thenComparingInt(e -> -reviews.getOrDefault(e.getKey(), new Reviews(0, 0)).count())
            .thenComparing(e -> e.getKey().toString());
    }

    /**
     * Who can't be the «Бренд тижня» of the week starting at `start`: the winner of the week
     * before (no 2 weeks in a row), and brands whose «Бренд тижня» the administrator removed.
     */
    private Set<UUID> barredFromWeek(Instant start, Instant now) {
        Set<UUID> barred = new java.util.HashSet<>();
        repository.week(RewardRules.previousWeekStart(start)).ifPresent(w -> barred.add(w.brandId()));
        repository.activeRevocations(now).forEach((brand, list) -> {
            if (list.stream().anyMatch(r -> r.reward() == Reward.BRAND_OF_WEEK)) {
                barred.add(brand);
            }
        });
        return barred;
    }

    /** At startup: a missed Monday is chosen late, while its 5 days still run. */
    boolean weekMissing(Instant now) {
        Instant start = RewardRules.weekStart(now);
        return now.isBefore(RewardRules.brandOfWeekEnd(start)) && repository.week(start).isEmpty();
    }

    // ---- GET /api/rewards ----------------------------------------------------------------

    PublicRewards publicRewards(Instant now) {
        BrandOfWeek week = repository.current(now)
            .map(w -> new BrandOfWeek(w.brandName(), w.startsAt(), w.endsAt())).orElse(null);
        Map<UUID, RewardRow> rows = repository.latestAll().stream()
            .collect(Collectors.toMap(RewardRow::brandId, r -> r));
        List<PublicBrand> brands = new ArrayList<>();
        for (BrandRow brand : repository.brands()) {
            RewardRow row = rows.get(brand.id());
            Tier tier = row == null ? Tier.NEW : row.tier();
            List<Badge> badges = row == null ? List.of() : row.badges();
            boolean isNew = RewardRules.newBrand(brand.firstPublishedAt(), now);
            if (tier == Tier.NEW && badges.isEmpty() && !isNew) {
                continue;
            }
            brands.add(new PublicBrand(brand.name(), tier, badges, RewardRules.feedBoost(tier, isNew), isNew));
        }
        return new PublicRewards(week, brands);
    }

    // ---- GET /api/cabinet/rewards --------------------------------------------------------

    /**
     * The brand's rewards: the level and badges buyers see now (the last snapshot) and, from the
     * live numbers, how much is missing to each badge, the next level and «Бренд тижня».
     */
    Cabinet cabinet(UUID brandId, Instant now) {
        BrandRow brand = repository.brand(brandId).orElse(new BrandRow(brandId, null, null));
        Optional<RewardRow> row = repository.latest(brandId);
        Snapshot live = numbers(now).getOrDefault(brandId, new Snapshot(0, new Reviews(0, 0), new Shipping(0, 0),
            new Replies(0, null), new Returns(0, 0)));
        Map<Reward, Revocation> revoked = new LinkedHashMap<>();
        for (Revocation r : repository.activeRevocations(now).getOrDefault(brandId, List.of())) {
            revoked.putIfAbsent(r.reward(), r);
        }
        Tier tier = row.map(RewardRow::tier).orElse(Tier.NEW);
        List<Badge> earned = row.map(RewardRow::badges).orElse(List.of());
        boolean isNew = RewardRules.newBrand(brand.firstPublishedAt(), now);
        return new Cabinet(tier, RewardRules.feedBoost(tier, isNew),
            isNew ? RewardRules.newBrandUntil(brand.firstPublishedAt()) : null,
            nextTier(tier, live),
            badgeProgress(live, earned, revoked),
            weekProgress(brandId, now),
            repository.weeksOf(brandId, HISTORY_LIMIT).stream()
                .map(w -> new RewardViews.WeekWin(w.startsAt(), w.endsAt(), w.revokedAt() != null)).toList(),
            row.map(RewardRow::period).orElse(null));
    }

    private static NextTier nextTier(Tier tier, Snapshot live) {
        Tier next = RewardRules.next(tier);
        if (next == null) {
            return null;
        }
        int needed = RewardRules.minOrders(next);
        int orders = live.completedOrders90d();
        boolean gold = next == Tier.GOLD;
        return new NextTier(next, orders, needed, Math.max(0, needed - orders),
            gold ? RewardRules.GOLD_MIN_RATING : null, gold ? live.reviews().average() : null);
    }

    private static List<BadgeProgress> badgeProgress(Snapshot s, List<Badge> earned, Map<Reward, Revocation> revoked) {
        List<BadgeProgress> result = new ArrayList<>();
        for (Badge badge : Badge.values()) {
            Revocation r = revoked.get(Reward.of(badge));
            boolean has = earned.contains(badge);
            result.add(switch (badge) {
                case BUYERS_FAVORITE -> new BadgeProgress(badge, has, r != null, until(r), s.reviews().average(),
                    RewardRules.FAVORITE_MIN_RATING, s.reviews().count(), RewardRules.FAVORITE_MIN_REVIEWS,
                    RewardRules.favoriteMissing(s.reviews().count(), s.reviews().ratingSum()));
                case FAST_SHIPPING -> new BadgeProgress(badge, has, r != null, until(r),
                    share(s.shipping().fast(), s.shipping().orders()), RewardRules.FAST_SHIPPING_MIN_SHARE,
                    s.shipping().orders(), RewardRules.FAST_SHIPPING_MIN_ORDERS,
                    RewardRules.fastShippingMissing(s.shipping().fast(), s.shipping().orders()));
                case FAST_REPLIES -> new BadgeProgress(badge, has, r != null, until(r),
                    round(s.replies().medianHours()), RewardRules.FAST_REPLIES_MAX_MEDIAN_HOURS,
                    s.replies().questions(), RewardRules.FAST_REPLIES_MIN_QUESTIONS,
                    RewardRules.fastRepliesMissing(s.replies().questions()));
                case FEW_RETURNS -> new BadgeProgress(badge, has, r != null, until(r),
                    share(s.returns().returned(), s.returns().sold()), RewardRules.FEW_RETURNS_MAX_SHARE,
                    s.returns().sold(), RewardRules.FEW_RETURNS_MIN_ITEMS,
                    RewardRules.fewReturnsMissing(s.returns().returned(), s.returns().sold()));
            });
        }
        return result;
    }

    private WeekProgress weekProgress(UUID brandId, Instant now) {
        Instant start = RewardRules.weekStart(now);
        Map<UUID, Completed> week = repository.completedOrders(start, now);
        Completed mine = week.getOrDefault(brandId, new Completed(0, 0, 0));
        int leader = week.entrySet().stream().filter(e -> !e.getKey().equals(brandId))
            .mapToInt(e -> e.getValue().orders()).max().orElse(0);
        // This week's winner can't win the week after; a removed «Бренд тижня» bars for 30 days.
        Optional<WeekRow> thisWeek = repository.week(start);
        boolean barred = thisWeek.map(w -> w.brandId().equals(brandId)).orElse(false)
            || repository.activeRevocations(now).getOrDefault(brandId, List.of()).stream()
                .anyMatch(r -> r.reward() == Reward.BRAND_OF_WEEK);
        boolean current = repository.current(now).map(w -> w.brandId().equals(brandId)).orElse(false);
        return new WeekProgress(current, !barred, mine.orders(), mine.items(), leader,
            Math.max(0, leader - mine.orders() + 1), Math.max(0, RewardRules.BRAND_OF_WEEK_MIN_ITEMS - mine.items()),
            RewardRules.BRAND_OF_WEEK_MIN_ITEMS, start.atZone(RewardRules.ZONE).plusWeeks(1).toInstant());
    }

    private static Instant until(Revocation r) {
        return r == null ? null : r.until();
    }

    private static Double share(int part, int whole) {
        return whole == 0 ? null : Math.round(part * 10000.0 / whole) / 10000.0;
    }

    private static Double round(Double value) {
        return value == null ? null : Math.round(value * 100) / 100.0;
    }

    // ---- /api/admin/rewards --------------------------------------------------------------

    AdminRewards adminList(Instant now) {
        AdminWeek week = repository.current(now).map(w -> new AdminWeek(w.brandId(), w.brandName(), w.startsAt(),
            w.endsAt(), w.completedOrders(), w.items(), w.amountUah(), w.reviews())).orElse(null);
        Map<UUID, RewardRow> rows = repository.latestAll().stream()
            .collect(Collectors.toMap(RewardRow::brandId, r -> r));
        Map<UUID, List<Revocation>> revocations = repository.activeRevocations(now);
        List<AdminBrand> brands = new ArrayList<>();
        for (BrandRow brand : repository.brands()) {
            RewardRow row = rows.get(brand.id());
            Tier tier = row == null ? Tier.NEW : row.tier();
            boolean isNew = RewardRules.newBrand(brand.firstPublishedAt(), now);
            Numbers numbers = row == null ? new Numbers(0, 0, null, 0, 0, null, 0, 0, 0)
                : new Numbers(row.completedOrders90d(), row.verifiedReviews(), row.ratingAverage(), row.shippedFast(),
                    row.shippingSample(), row.replyMedianHours(), row.replySample(), row.returnedItems90d(),
                    row.soldItems90d());
            brands.add(new AdminBrand(brand.id(), brand.name(), row == null ? null : row.period(), tier,
                row == null ? List.of() : row.badges(), RewardRules.feedBoost(tier, isNew), numbers,
                revocations.getOrDefault(brand.id(), List.of()).stream()
                    .map(r -> new AdminRevocation(r.reward(), r.reason(), r.createdAt(), r.until())).toList()));
        }
        return new AdminRewards(week, brands);
    }

    /**
     * Removes a reward with a reason: a badge or the level at once and for 30 days (the daily
     * recounts keep it removed), «Бренд тижня» at once (and the brand can't win for 30 days).
     */
    @Transactional
    AdminRewards revoke(UUID adminId, UUID brandId, RevokeRequest body, Instant now) {
        Reward reward = parseReward(body == null ? null : body.reward());
        String reason = body == null || body.reason() == null ? "" : body.reason().strip();
        Map<String, ErrorCode> fields = new LinkedHashMap<>();
        if (reward == null) {
            fields.put("reward", ErrorCode.VALIDATION_FAILED);
        }
        if (reason.isEmpty() || reason.length() > MAX_REASON) {
            fields.put("reason", ErrorCode.VALIDATION_FAILED);
        }
        if (!fields.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED,
                "reward must be a badge, TIER or BRAND_OF_WEEK; reason 1-500 characters", fields);
        }
        if (repository.brand(brandId).isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "No such brand");
        }
        boolean held = switch (reward) {
            case BRAND_OF_WEEK -> repository.revokeWeek(brandId, now, reason, adminId) == 1;
            case TIER -> repository.latest(brandId).map(r -> repository.resetTier(r.id()) == 1).orElse(false);
            default -> repository.latest(brandId)
                .map(r -> repository.removeBadge(r.id(), reward.badge()) == 1).orElse(false);
        };
        if (!held) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.INVALID_STATE, "The brand does not hold " + reward);
        }
        repository.revoke(brandId, reward, reason, adminId, now, now.plus(RewardRules.REVOCATION_LENGTH));
        log.info("Reward {} of brand {} removed by administrator {}", reward, brandId, adminId);
        return adminList(now);
    }

    private static Reward parseReward(String value) {
        if (value == null) {
            return null;
        }
        try {
            return Reward.valueOf(value.strip());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
