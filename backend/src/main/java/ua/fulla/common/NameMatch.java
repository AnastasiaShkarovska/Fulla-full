package ua.fulla.common;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.Normalizer;
import java.util.Locale;

/**
 * The name typed at login against the saved one (ADR-0018): the brand name at brand login, the
 * buyer's name at buyer login. Case, surrounding and repeated spaces and Unicode forms (NFKC)
 * don't matter; compared in constant time.
 */
public final class NameMatch {

    private NameMatch() {}

    /** Whether {@code typed} is {@code saved}; a missing saved name is not checked (true). */
    public static boolean same(String saved, String typed) {
        if (saved == null) {
            return true;
        }
        if (typed == null) {
            return false;
        }
        return MessageDigest.isEqual(key(saved).getBytes(StandardCharsets.UTF_8),
            key(typed).getBytes(StandardCharsets.UTF_8));
    }

    /** NFKC, trimmed (non-breaking spaces too), runs of spaces → one, lower case. */
    public static String key(String name) {
        String normalized = Normalizer.normalize(name, Normalizer.Form.NFKC);
        return UnicodeText.trim(normalized).replaceAll("[\\s\\p{Z}]+", " ").toLowerCase(Locale.ROOT);
    }
}
