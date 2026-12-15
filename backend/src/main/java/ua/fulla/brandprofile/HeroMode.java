package ua.fulla.brandprofile;

import java.util.Locale;

/**
 * How a brand's slide of the hero carousel on the home page looks (ADR-0032); stored as
 * {@code brand_profiles.hero_mode}, UPPER_CASE in the DB and in JSON.
 */
public enum HeroMode {
    /** «FULLA обере сама»: two photos of the brand's Published cards in calm colours (the default). */
    AUTO,
    /** «Одне горизонтальне»: the brand's one landscape photo over the whole right part. */
    WIDE,
    /** «Два вертикальні»: the brand's two portrait photos in the two photo cards, in its order. */
    PAIR;

    /** The mode of a request value (case ignored), or null when it is not one. */
    static HeroMode parse(String value) {
        if (value == null) {
            return null;
        }
        try {
            return valueOf(value.strip().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
