package ua.fulla.rewards;

import java.util.Locale;

/** What the administrator can remove (ADR-0037): a badge, the level, or «Бренд тижня». */
enum Reward {
    BUYERS_FAVORITE, FAST_SHIPPING, FAST_REPLIES, FEW_RETURNS, TIER, BRAND_OF_WEEK;

    String db() {
        return name().toLowerCase(Locale.ROOT);
    }

    static Reward fromDb(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }

    /** The badge this reward is, or null for TIER and BRAND_OF_WEEK. */
    Badge badge() {
        return switch (this) {
            case BUYERS_FAVORITE -> Badge.BUYERS_FAVORITE;
            case FAST_SHIPPING -> Badge.FAST_SHIPPING;
            case FAST_REPLIES -> Badge.FAST_REPLIES;
            case FEW_RETURNS -> Badge.FEW_RETURNS;
            case TIER, BRAND_OF_WEEK -> null;
        };
    }

    static Reward of(Badge badge) {
        return valueOf(badge.name());
    }
}
