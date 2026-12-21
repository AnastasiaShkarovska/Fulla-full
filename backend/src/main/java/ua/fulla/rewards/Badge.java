package ua.fulla.rewards;

import java.util.Locale;

/** A brand badge (ADR-0037), recounted daily: lower case in the DB, UPPER_CASE in JSON. */
public enum Badge {
    /** «Улюблений бренд покупців». */
    BUYERS_FAVORITE,
    /** «Швидка відправка». */
    FAST_SHIPPING,
    /** «Швидко відповідає». */
    FAST_REPLIES,
    /** «Мало повернень». */
    FEW_RETURNS;

    String db() {
        return name().toLowerCase(Locale.ROOT);
    }

    static Badge fromDb(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
