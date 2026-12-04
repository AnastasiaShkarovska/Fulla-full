package ua.fulla.products;

import java.util.Arrays;
import java.util.Locale;
import java.util.Optional;

/**
 * Who a card is for: «Жіноче», «Чоловіче» or «Унісекс». Stored lowercase in
 * {@code products.gender} (CHECK), sent in JSON UPPER_CASE ({@code "WOMEN"}); the catalogue and
 * the feed take it lowercase in the URL ({@code ?gender=women}). A unisex card belongs to neither
 * section: it is shown only where no gender is chosen.
 */
public enum ProductGender {
    WOMEN,
    MEN,
    UNISEX;

    /** The DB value and the query parameter: {@code women}, {@code men}, {@code unisex}. */
    public String key() {
        return name().toLowerCase(Locale.ROOT);
    }

    /** {@code women} / {@code WOMEN} → WOMEN; anything else empty. */
    public static Optional<ProductGender> fromKey(String key) {
        if (key == null) {
            return Optional.empty();
        }
        String upper = key.strip().toUpperCase(Locale.ROOT);
        return Arrays.stream(values()).filter(g -> g.name().equals(upper)).findFirst();
    }

    /** Reads the DB column; an unknown value can't exist because of the CHECK. */
    static ProductGender fromColumn(String key) {
        return fromKey(key).orElseThrow(() -> new IllegalStateException("Unknown gender " + key));
    }
}
