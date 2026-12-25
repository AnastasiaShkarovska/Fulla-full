package ua.fulla.advertising;

import java.util.Locale;

/** The advertising formats of /advertise: UPPER_CASE in JSON, lower case in the database. */
enum AdFormat {
    HOME_BANNER,
    FEED_BOOST,
    WEEKLY_LOOK,
    MENU_SELECTION,
    INSTAGRAM;

    String dbValue() {
        return name().toLowerCase(Locale.ROOT);
    }

    static AdFormat fromDb(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
