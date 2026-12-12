package ua.fulla.feed;

import java.time.Duration;

/**
 * The server's numbers of the swipe-feed ranking (ADR-0031). The rest of the numbers are in the
 * frontend's {@code features/feed/feedRules.ts}; the ADR lists both, and the shared ones
 * (thresholds, window) must stay equal.
 */
final class FeedRules {

    /** The forecast of a place is fetched at most once in this time (cached per region). */
    static final Duration WEATHER_CACHE = Duration.ofHours(3);
    /** A failed forecast is not asked again for this long (the season alone counts meanwhile). */
    static final Duration WEATHER_RETRY = Duration.ofMinutes(15);
    /** Below this mean temperature of today, °C: «COLD» (warm clothes up). */
    static final double COLD_BELOW_C = 5;
    /** Above it: «HOT» (light clothes up). */
    static final double HOT_ABOVE_C = 22;
    /** Rain: at least this much precipitation today, mm… */
    static final double RAIN_MM = 1.0;
    /** …or at least this probability of it, %. */
    static final int RAIN_PROBABILITY = 60;

    /** «Популярне зараз»: likes of the last this many hours. */
    static final int POPULAR_WINDOW_HOURS = 24;
    /** The popular list is counted again at most once in this time. */
    static final Duration POPULAR_CACHE = Duration.ofMinutes(5);
    /** At most this many products in the popular list. */
    static final int POPULAR_LIMIT = 500;

    private FeedRules() {}
}
