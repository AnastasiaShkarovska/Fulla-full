package ua.fulla.reviews;

import java.util.Locale;
import java.util.Optional;

/** «Як сів розмір»: UPPER_CASE in JSON, lower case in the database. */
public enum ReviewFit {
    TRUE_TO_SIZE,
    RUNS_SMALL,
    RUNS_LARGE;

    String key() {
        return name().toLowerCase(Locale.ROOT);
    }

    static Optional<ReviewFit> fromKey(String key) {
        if (key == null) {
            return Optional.empty();
        }
        for (ReviewFit fit : values()) {
            if (fit.key().equals(key) || fit.name().equals(key)) {
                return Optional.of(fit);
            }
        }
        return Optional.empty();
    }
}
