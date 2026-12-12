package ua.fulla.products;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;

/**
 * A brand's sale on a card («Знижки й акції»): {@code products.old_price_uah} is the price before
 * the sale, {@code sale_ends_at} (optional) when it ends. While the sale is on, the buyer pays
 * {@code price_uah}; after {@code sale_ends_at} the sale is over and the old price is the price
 * again. Every query that shows or charges a price uses these SQL fragments, so the feed, the
 * search, the cart and the order always agree.
 */
public final class Sale {

    public static final ZoneId KYIV = ZoneId.of("Europe/Kyiv");
    private static final DateTimeFormatter DOTTED = DateTimeFormatter.ofPattern("dd.MM.uuuu");

    private Sale() {}

    /** SQL: is the sale of the card {@code p} on now. */
    public static String activeSql(String p) {
        return "(" + p + ".old_price_uah IS NOT NULL AND (" + p + ".sale_ends_at IS NULL OR " + p
            + ".sale_ends_at > now()))";
    }

    /** SQL: the price to pay now (the old price again once the sale is over). */
    public static String priceSql(String p) {
        return "(CASE WHEN " + p + ".old_price_uah IS NOT NULL AND " + p + ".sale_ends_at IS NOT NULL AND "
            + p + ".sale_ends_at <= now() THEN " + p + ".old_price_uah ELSE " + p + ".price_uah END)";
    }

    /** SQL: the old price while the sale is on, else null. */
    public static String oldPriceSql(String p) {
        return "(CASE WHEN " + activeSql(p) + " THEN " + p + ".old_price_uah END)";
    }

    /** SQL: the sale's end while it is on, else null. */
    public static String endsAtSql(String p) {
        return "(CASE WHEN " + activeSql(p) + " THEN " + p + ".sale_ends_at END)";
    }

    /** SQL: the discount in percent while the sale is on, else 0 (for «Найбільша знижка»). */
    public static String percentSql(String p) {
        return "(CASE WHEN " + activeSql(p) + " THEN round((" + p + ".old_price_uah - " + p
            + ".price_uah) * 100.0 / " + p + ".old_price_uah) ELSE 0 END)";
    }

    /** «−25%»: the discount rounded to a whole percent (half up). */
    public static int percent(int oldPriceUah, int priceUah) {
        return (int) Math.round((oldPriceUah - priceUah) * 100.0 / oldPriceUah);
    }

    /** «Акція до 15.12.2026»: the sale lasts to the end of that day in Kyiv. */
    public static Instant endOf(LocalDate lastDay) {
        return lastDay.plusDays(1).atStartOfDay(KYIV).toInstant();
    }

    /** The last day of a sale that ends at {@code endsAt} (the inverse of {@link #endOf}). */
    public static LocalDate lastDay(Instant endsAt) {
        return endsAt.minusSeconds(1).atZone(KYIV).toLocalDate();
    }

    /** {@code 2026-12-15} or {@code 15.12.2026}; null when it is neither. */
    public static LocalDate parseDay(String text) {
        if (text == null || text.isBlank()) {
            return null;
        }
        String clean = text.strip();
        try {
            return clean.contains(".") ? LocalDate.parse(clean, DOTTED) : LocalDate.parse(clean);
        } catch (DateTimeParseException e) {
            return null;
        }
    }
}
