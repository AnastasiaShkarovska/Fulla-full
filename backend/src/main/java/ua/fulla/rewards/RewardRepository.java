package ua.fulla.rewards;

import java.math.BigDecimal;
import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * SQL of the brand rewards (ADR-0037). The «what counts» rules (anti-fraud) live in the fragments
 * below and in nothing else:
 * <ul>
 *   <li>{@link #NOT_OWN}: the order is not the brand's own (its email, or its buyer account's
 *       email, is not the brand account's email);</li>
 *   <li>{@link #NOT_RETURNED}: no RETURN request of the brand order that still counts (ADR-0034's
 *       rule: not cancelled, not closed without a refund or an exchange);</li>
 *   <li>{@link #COMPLETED}: delivered, paid (card) or handed over (COD), not own, not returned.</li>
 * </ul>
 * Every fragment expects the aliases {@code bo} (brand_orders) and {@code o} (orders).
 */
@Repository
class RewardRepository {

    /** A return request that still counts against what was bought (ReturnRepository.COUNTED). */
    private static final String RETURN_COUNTS = """
        r.type = 'return' AND r.status <> 'cancelled'
            AND NOT (r.status = 'closed' AND r.refunded_at IS NULL AND r.exchange_shipped_at IS NULL)
        """;

    static final String NOT_OWN = """
        NOT EXISTS (SELECT 1 FROM brand_accounts ba LEFT JOIN buyer_accounts own ON own.id = o.buyer_id
                    WHERE ba.id = bo.brand_id AND (lower(o.email) = ba.email OR own.email = ba.email))
        """;

    static final String NOT_RETURNED = "NOT EXISTS (SELECT 1 FROM return_requests r WHERE r.brand_order_id = bo.id AND "
        + RETURN_COUNTS + ")";

    static final String COMPLETED = "bo.status = 'delivered' AND bo.payment_status IN ('paid', 'cod') AND "
        + NOT_OWN + " AND " + NOT_RETURNED;

    private final JdbcClient jdbc;

    RewardRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // ---- the numbers ---------------------------------------------------------------------

    /** Completed orders of a brand delivered in [from, to): how many, their items, what was paid. */
    record Completed(int orders, int items, int amountUah) {}

    Map<UUID, Completed> completedOrders(Instant from, Instant to) {
        return jdbc.sql("""
                SELECT bo.brand_id, count(*) AS orders,
                       COALESCE(sum((SELECT sum(oi.quantity) FROM order_items oi WHERE oi.brand_order_id = bo.id)), 0)
                           AS items,
                       COALESCE(sum(bo.amount_uah), 0) AS amount
                FROM brand_orders bo
                JOIN orders o ON o.id = bo.order_id
                WHERE %s AND bo.delivered_at >= :from AND bo.delivered_at < :to
                GROUP BY bo.brand_id
                """.formatted(COMPLETED))
            .param("from", ts(from)).param("to", ts(to))
            .query((rs, n) -> Map.entry(uuid(rs, "brand_id"),
                new Completed(rs.getInt("orders"), rs.getInt("items"), rs.getInt("amount"))))
            .list().stream().collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
    }

    /** Verified reviews written in [from, to): how many and the sum of their ratings. */
    record Reviews(int count, int ratingSum) {
        Double average() {
            return count == 0 ? null : Math.round(ratingSum * 100.0 / count) / 100.0;
        }
    }

    Map<UUID, Reviews> verifiedReviews(Instant from, Instant to) {
        return jdbc.sql("""
                SELECT p.brand_id, count(*) AS reviews, sum(rv.rating) AS rating_sum
                FROM product_reviews rv
                JOIN products p ON p.id = rv.product_id
                WHERE rv.status = 'published' AND p.brand_id IS NOT NULL
                  AND rv.created_at >= :from AND rv.created_at < :to
                  AND EXISTS (SELECT 1 FROM order_items oi
                              JOIN brand_orders bo ON bo.id = oi.brand_order_id
                              JOIN orders o ON o.id = bo.order_id
                              WHERE oi.product_id = rv.product_id AND o.buyer_id = rv.buyer_id AND %s)
                GROUP BY p.brand_id
                """.formatted(COMPLETED))
            .param("from", ts(from)).param("to", ts(to))
            .query((rs, n) -> Map.entry(uuid(rs, "brand_id"),
                new Reviews(rs.getInt("reviews"), rs.getInt("rating_sum"))))
            .list().stream().collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
    }

    /** Paid / COD, not cancelled orders created in the window, and how many went out in time. */
    record Shipping(int fast, int orders) {}

    Map<UUID, Shipping> shipping(Instant now, int windowDays, int maxDays) {
        return jdbc.sql("""
                SELECT bo.brand_id,
                       count(*) FILTER (WHERE bo.shipped_at IS NOT NULL
                           AND bo.shipped_at <= bo.created_at + make_interval(days => :maxDays)) AS fast,
                       count(*) AS orders
                FROM brand_orders bo
                JOIN orders o ON o.id = bo.order_id
                WHERE bo.created_at >= :now - make_interval(days => :window) AND bo.created_at < :now
                  AND bo.payment_status IN ('paid', 'cod', 'refunded') AND bo.status <> 'cancelled'
                  AND NOT (bo.shipped_at IS NULL AND bo.created_at > :now - make_interval(days => :maxDays))
                  AND %s
                GROUP BY bo.brand_id
                """.formatted(NOT_OWN))
            .param("now", ts(now)).param("window", windowDays).param("maxDays", maxDays)
            .query((rs, n) -> Map.entry(uuid(rs, "brand_id"), new Shipping(rs.getInt("fast"), rs.getInt("orders"))))
            .list().stream().collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
    }

    /** Question threads of the window and the median hours to the brand's first answer. */
    record Replies(int questions, Double medianHours) {}

    Map<UUID, Replies> replies(Instant now, int windowDays) {
        return jdbc.sql("""
                SELECT q.brand_id, count(*) AS questions,
                       percentile_cont(0.5) WITHIN GROUP (
                           ORDER BY extract(epoch FROM (COALESCE(fb.at, :now) - fq.at)) / 3600.0) AS median
                FROM product_questions q
                JOIN buyer_accounts asker ON asker.id = q.buyer_id
                JOIN brand_accounts ba ON ba.id = q.brand_id
                CROSS JOIN LATERAL (SELECT min(m.created_at) AS at FROM question_messages m
                                    WHERE m.question_id = q.id AND m.author_type = 'buyer') fq
                CROSS JOIN LATERAL (SELECT min(m.created_at) AS at FROM question_messages m
                                    WHERE m.question_id = q.id AND m.author_type = 'brand'
                                      AND m.created_at >= fq.at) fb
                WHERE q.created_at >= :now - make_interval(days => :window) AND q.created_at < :now
                  AND fq.at IS NOT NULL
                  AND (asker.email IS NULL OR asker.email <> ba.email)
                GROUP BY q.brand_id
                """)
            .param("now", ts(now)).param("window", windowDays)
            .query((rs, n) -> {
                BigDecimal median = rs.getBigDecimal("median");
                return Map.entry(uuid(rs, "brand_id"), new Replies(rs.getInt("questions"),
                    median == null ? null : median.doubleValue()));
            })
            .list().stream().collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
    }

    /** Items of delivered paid orders of the window, and how many of them are being / were returned. */
    record Returns(int returned, int sold) {}

    Map<UUID, Returns> returns(Instant now, int windowDays) {
        return jdbc.sql("""
                SELECT bo.brand_id, COALESCE(sum(oi.quantity), 0) AS sold,
                       COALESCE(sum(LEAST(oi.quantity,
                           (SELECT COALESCE(sum(ri.quantity), 0) FROM return_items ri
                            JOIN return_requests r ON r.id = ri.return_id
                            WHERE ri.order_item_id = oi.id AND %s))), 0) AS returned
                FROM brand_orders bo
                JOIN orders o ON o.id = bo.order_id
                JOIN order_items oi ON oi.brand_order_id = bo.id
                WHERE bo.status = 'delivered' AND bo.payment_status IN ('paid', 'cod', 'refunded')
                  AND bo.delivered_at >= :now - make_interval(days => :window) AND bo.delivered_at < :now
                  AND %s
                GROUP BY bo.brand_id
                """.formatted(RETURN_COUNTS, NOT_OWN))
            .param("now", ts(now)).param("window", windowDays)
            .query((rs, n) -> Map.entry(uuid(rs, "brand_id"), new Returns(rs.getInt("returned"), rs.getInt("sold"))))
            .list().stream().collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
    }

    /** A brand that can be rewarded: an account with a name; its first publication (or null). */
    record BrandRow(UUID id, String name, Instant firstPublishedAt) {}

    List<BrandRow> brands() {
        return jdbc.sql("""
                SELECT ba.id, bp.name,
                       (SELECT min(p.first_published_at) FROM products p WHERE p.brand_id = ba.id) AS first_published_at
                FROM brand_accounts ba
                JOIN brand_profiles bp ON bp.brand_id = ba.id
                WHERE bp.name IS NOT NULL
                ORDER BY bp.name, ba.id
                """)
            .query((rs, n) -> new BrandRow(uuid(rs, "id"), rs.getString("name"), instant(rs, "first_published_at")))
            .list();
    }

    Optional<BrandRow> brand(UUID id) {
        return brands().stream().filter(b -> b.id().equals(id)).findFirst();
    }

    // ---- brand_rewards -------------------------------------------------------------------

    /** A snapshot row (with the brand's name). */
    record RewardRow(UUID id, UUID brandId, String brandName, LocalDate period, Tier tier, List<Badge> badges,
            int completedOrders90d, int verifiedReviews, Double ratingAverage, int shippedFast, int shippingSample,
            Double replyMedianHours, int replySample, int returnedItems90d, int soldItems90d, Instant computedAt) {}

    void upsert(UUID brandId, LocalDate period, Tier tier, List<Badge> badges, Snapshot s, Instant now) {
        jdbc.sql("""
                INSERT INTO brand_rewards (brand_id, period, tier, badges, completed_orders_90d, verified_reviews,
                                           rating_average, shipped_fast, shipping_sample, reply_median_hours,
                                           reply_sample, returned_items_90d, sold_items_90d, computed_at)
                VALUES (:brand, :period, :tier, CAST(:badges AS varchar(20)[]), :orders, :reviews, :rating, :fast,
                        :shipSample, :median, :replySample, :returned, :sold, :now)
                ON CONFLICT (brand_id, period) DO UPDATE SET
                    tier = EXCLUDED.tier, badges = EXCLUDED.badges,
                    completed_orders_90d = EXCLUDED.completed_orders_90d,
                    verified_reviews = EXCLUDED.verified_reviews, rating_average = EXCLUDED.rating_average,
                    shipped_fast = EXCLUDED.shipped_fast, shipping_sample = EXCLUDED.shipping_sample,
                    reply_median_hours = EXCLUDED.reply_median_hours, reply_sample = EXCLUDED.reply_sample,
                    returned_items_90d = EXCLUDED.returned_items_90d, sold_items_90d = EXCLUDED.sold_items_90d,
                    computed_at = EXCLUDED.computed_at
                """)
            .param("brand", brandId).param("period", period).param("tier", tier.db())
            .param("badges", arrayLiteral(badges)).param("orders", s.completedOrders90d())
            .param("reviews", s.reviews().count()).param("rating", s.reviews().average())
            .param("fast", s.shipping().fast()).param("shipSample", s.shipping().orders())
            .param("median", s.replies().medianHours() == null ? null
                : Math.round(s.replies().medianHours() * 100) / 100.0)
            .param("replySample", s.replies().questions())
            .param("returned", s.returns().returned()).param("sold", s.returns().sold())
            .param("now", ts(now))
            .update();
    }

    /** The numbers of one brand behind a snapshot. */
    record Snapshot(int completedOrders90d, Reviews reviews, Shipping shipping, Replies replies, Returns returns) {}

    private static final String REWARD_COLUMNS = """
        r.id, r.brand_id, bp.name, r.period, r.tier, r.badges, r.completed_orders_90d, r.verified_reviews,
        r.rating_average, r.shipped_fast, r.shipping_sample, r.reply_median_hours, r.reply_sample,
        r.returned_items_90d, r.sold_items_90d, r.computed_at
        """;

    /** The newest snapshot of every brand. */
    List<RewardRow> latestAll() {
        return jdbc.sql("""
                SELECT DISTINCT ON (r.brand_id) %s
                FROM brand_rewards r
                JOIN brand_profiles bp ON bp.brand_id = r.brand_id
                ORDER BY r.brand_id, r.period DESC
                """.formatted(REWARD_COLUMNS))
            .query(RewardRepository::rewardRow).list();
    }

    Optional<RewardRow> latest(UUID brandId) {
        return jdbc.sql("""
                SELECT %s
                FROM brand_rewards r
                JOIN brand_profiles bp ON bp.brand_id = r.brand_id
                WHERE r.brand_id = :brand
                ORDER BY r.period DESC
                LIMIT 1
                """.formatted(REWARD_COLUMNS))
            .param("brand", brandId).query(RewardRepository::rewardRow).optional();
    }

    boolean hasSnapshot(LocalDate period) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM brand_rewards WHERE period = :period)")
            .param("period", period).query(Boolean.class).single();
    }

    /** Removes a badge from a snapshot at once (the administrator). */
    int removeBadge(UUID rowId, Badge badge) {
        return jdbc.sql("""
                UPDATE brand_rewards SET badges = array_remove(badges, CAST(:badge AS varchar(20)))
                WHERE id = :id AND CAST(:badge AS varchar(20)) = ANY(badges)
                """)
            .param("id", rowId).param("badge", badge.db()).update();
    }

    /** Sets a snapshot's level back to NEW at once (the administrator). */
    int resetTier(UUID rowId) {
        return jdbc.sql("UPDATE brand_rewards SET tier = 'new' WHERE id = :id AND tier <> 'new'")
            .param("id", rowId).update();
    }

    // ---- revocations ---------------------------------------------------------------------

    record Revocation(UUID brandId, Reward reward, String reason, UUID adminId, Instant createdAt, Instant until) {}

    void revoke(UUID brandId, Reward reward, String reason, UUID adminId, Instant now, Instant until) {
        jdbc.sql("""
                INSERT INTO brand_reward_revocations (brand_id, reward, reason, admin_id, created_at, until)
                VALUES (:brand, :reward, :reason, :admin, :now, :until)
                """)
            .param("brand", brandId).param("reward", reward.db()).param("reason", reason).param("admin", adminId)
            .param("now", ts(now)).param("until", ts(until))
            .update();
    }

    /** Removals still in force at `now`, by brand. */
    Map<UUID, List<Revocation>> activeRevocations(Instant now) {
        Map<UUID, List<Revocation>> result = new HashMap<>();
        jdbc.sql("""
                SELECT brand_id, reward, reason, admin_id, created_at, until
                FROM brand_reward_revocations
                WHERE until > :now AND created_at <= :now
                ORDER BY created_at DESC
                """)
            .param("now", ts(now))
            .query((rs, n) -> new Revocation(uuid(rs, "brand_id"), Reward.fromDb(rs.getString("reward")),
                rs.getString("reason"), uuid(rs, "admin_id"), instant(rs, "created_at"), instant(rs, "until")))
            .list()
            .forEach(r -> result.computeIfAbsent(r.brandId(), k -> new ArrayList<>()).add(r));
        return result;
    }

    // ---- brand_of_week -------------------------------------------------------------------

    record WeekRow(UUID id, UUID brandId, String brandName, Instant startsAt, Instant endsAt, int completedOrders,
            int items, int amountUah, int reviews, Instant revokedAt, String revokeReason) {}

    /** Writes the week's winner once: a second run (or instance) for the same Monday changes nothing. */
    boolean insertWeek(UUID brandId, Instant startsAt, Instant endsAt, Completed week, int reviews) {
        return jdbc.sql("""
                INSERT INTO brand_of_week (brand_id, starts_at, ends_at, completed_orders, items, amount_uah, reviews)
                VALUES (:brand, :starts, :ends, :orders, :items, :amount, :reviews)
                ON CONFLICT (starts_at) DO NOTHING
                """)
            .param("brand", brandId).param("starts", ts(startsAt)).param("ends", ts(endsAt))
            .param("orders", week.orders()).param("items", week.items()).param("amount", week.amountUah())
            .param("reviews", reviews)
            .update() == 1;
    }

    private static final String WEEK_SELECT = """
        SELECT w.id, w.brand_id, bp.name, w.starts_at, w.ends_at, w.completed_orders, w.items, w.amount_uah,
               w.reviews, w.revoked_at, w.revoke_reason
        FROM brand_of_week w
        JOIN brand_profiles bp ON bp.brand_id = w.brand_id
        """;

    Optional<WeekRow> week(Instant startsAt) {
        return jdbc.sql(WEEK_SELECT + " WHERE w.starts_at = :starts")
            .param("starts", ts(startsAt)).query(RewardRepository::weekRow).optional();
    }

    /** The «Бренд тижня» shown at `now` (not revoked), if any. */
    Optional<WeekRow> current(Instant now) {
        return jdbc.sql(WEEK_SELECT + """
                 WHERE w.starts_at <= :now AND w.ends_at > :now AND w.revoked_at IS NULL
                ORDER BY w.starts_at DESC LIMIT 1
                """)
            .param("now", ts(now)).query(RewardRepository::weekRow).optional();
    }

    /** The brand's weeks as «Бренд тижня», newest first (at most `limit`), revoked ones too. */
    List<WeekRow> weeksOf(UUID brandId, int limit) {
        return jdbc.sql(WEEK_SELECT + " WHERE w.brand_id = :brand ORDER BY w.starts_at DESC LIMIT :limit")
            .param("brand", brandId).param("limit", limit).query(RewardRepository::weekRow).list();
    }

    int revokeWeek(UUID brandId, Instant now, String reason, UUID adminId) {
        return jdbc.sql("""
                UPDATE brand_of_week SET revoked_at = :now, revoke_reason = :reason, revoked_by = :admin
                WHERE brand_id = :brand AND starts_at <= :now AND ends_at > :now AND revoked_at IS NULL
                """)
            .param("brand", brandId).param("now", ts(now)).param("reason", reason).param("admin", adminId)
            .update();
    }

    // ---- mapping -------------------------------------------------------------------------

    private static RewardRow rewardRow(ResultSet rs, int n) throws SQLException {
        return new RewardRow(uuid(rs, "id"), uuid(rs, "brand_id"), rs.getString("name"),
            rs.getObject("period", LocalDate.class), Tier.fromDb(rs.getString("tier")), badges(rs.getArray("badges")),
            rs.getInt("completed_orders_90d"), rs.getInt("verified_reviews"), dbl(rs, "rating_average"),
            rs.getInt("shipped_fast"), rs.getInt("shipping_sample"), dbl(rs, "reply_median_hours"),
            rs.getInt("reply_sample"), rs.getInt("returned_items_90d"), rs.getInt("sold_items_90d"),
            instant(rs, "computed_at"));
    }

    private static WeekRow weekRow(ResultSet rs, int n) throws SQLException {
        return new WeekRow(uuid(rs, "id"), uuid(rs, "brand_id"), rs.getString("name"), instant(rs, "starts_at"),
            instant(rs, "ends_at"), rs.getInt("completed_orders"), rs.getInt("items"), rs.getInt("amount_uah"),
            rs.getInt("reviews"), instant(rs, "revoked_at"), rs.getString("revoke_reason"));
    }

    private static List<Badge> badges(Array array) throws SQLException {
        if (array == null) {
            return List.of();
        }
        List<Badge> result = new ArrayList<>();
        for (Object value : (Object[]) array.getArray()) {
            result.add(Badge.fromDb((String) value));
        }
        result.sort(null);
        return List.copyOf(result);
    }

    private static String arrayLiteral(List<Badge> badges) {
        return badges.stream().map(Badge::db).collect(Collectors.joining(",", "{", "}"));
    }

    private static UUID uuid(ResultSet rs, String column) throws SQLException {
        return rs.getObject(column, UUID.class);
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp value = rs.getTimestamp(column);
        return value == null ? null : value.toInstant();
    }

    private static Double dbl(ResultSet rs, String column) throws SQLException {
        BigDecimal value = rs.getBigDecimal(column);
        return value == null ? null : value.doubleValue();
    }

    private static OffsetDateTime ts(Instant instant) {
        return instant == null ? null : instant.atOffset(ZoneOffset.UTC);
    }
}
