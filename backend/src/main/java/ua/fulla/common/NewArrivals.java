package ua.fulla.common;

import java.time.Duration;
import java.time.Instant;

/**
 * «Новинки» (ADR-0036): the ONE rule of what is new on FULLA. A card is new while its
 * {@code products.first_published_at} — the moment it was published for the first time, never
 * reset — is within the last {@link #NEW_ARRIVAL_DAYS} days. A republish, a return from Draft and
 * a re-import move the card in the feed ({@code published_at}) but never make it new again.
 * The «Новинки» page widens its window to {@link #EXTENDED_DAYS} days while fewer than
 * {@link #MIN_COUNT} cards are new. The frontend gets these numbers from {@code GET /api/config}
 * and every card's {@code isNew} / {@code newUntil}; it has no rule of its own.
 */
public final class NewArrivals {

    /** A card is new for this many days after its first publication. */
    public static final int NEW_ARRIVAL_DAYS = 14;

    /** The «Новинки» page's wider window while fewer than {@link #MIN_COUNT} cards are new. */
    public static final int EXTENDED_DAYS = 30;

    /** Fewer new cards than this: the «Новинки» page shows the last {@link #EXTENDED_DAYS} days. */
    public static final int MIN_COUNT = 12;

    private NewArrivals() {
    }

    /** Until when a card first published at {@code first} is new; null for a card never published. */
    public static Instant newUntil(Instant first) {
        return first == null ? null : first.plus(Duration.ofDays(NEW_ARRIVAL_DAYS));
    }

    /** New at {@code now}: first published within the last 14 days (the moment itself included). */
    public static boolean isNew(Instant first, Instant now) {
        return first != null && !first.isAfter(now) && now.isBefore(newUntil(first));
    }

    /** The «Новинки» page's window: 14 days, or 30 when fewer than 12 cards are new in 14. */
    public static int windowDays(long newInFourteenDays) {
        return newInFourteenDays < MIN_COUNT ? EXTENDED_DAYS : NEW_ARRIVAL_DAYS;
    }

    /** First published within the last {@code days} days at {@code now}. */
    public static boolean within(Instant first, Instant now, int days) {
        return first != null && !first.isAfter(now) && now.isBefore(first.plus(Duration.ofDays(days)));
    }
}
