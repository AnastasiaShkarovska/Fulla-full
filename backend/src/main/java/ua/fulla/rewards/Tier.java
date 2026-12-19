package ua.fulla.rewards;

import java.util.Locale;

/** A brand's level (ADR-0037): lower case in the DB, UPPER_CASE in JSON. */
public enum Tier {
    NEW, SILVER, GOLD;

    String db() {
        return name().toLowerCase(Locale.ROOT);
    }

    static Tier fromDb(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
