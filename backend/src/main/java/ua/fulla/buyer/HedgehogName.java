package ua.fulla.buyer;

import java.util.regex.Pattern;

/**
 * The rule for the hedgehog's name in «Гардероб їжачка»: trimmed, 1–20 characters of Ukrainian
 * and Latin letters, digits, space, hyphen and apostrophe (', ’, ʼ); no emoji. Empty = no name.
 * The frontend repeats it in shared/validation.ts; both are checked against
 * frontend/src/shared/avatar/hedgehogName.examples.json (R-T17).
 */
final class HedgehogName {

    static final int MAX_LENGTH = 20;

    /** Ukrainian letters, Latin letters, digits, space, hyphen, the three apostrophes. */
    private static final Pattern ALLOWED = Pattern.compile(
        "[A-Za-z0-9А-ЩЬЮЯа-щьюя"
            + "ҐґЄєІіЇї '’ʼ-]{1," + MAX_LENGTH + "}");

    private HedgehogName() {}

    /** The name to store: trimmed; null for null or blank (the name is removed). */
    static String normalize(String raw) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.strip();
        return trimmed.isEmpty() ? null : trimmed;
    }

    /** Whether a normalized name may be stored (null = no name, always allowed). */
    static boolean isValid(String normalized) {
        return normalized == null || ALLOWED.matcher(normalized).matches();
    }
}
