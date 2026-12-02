package ua.fulla.feed;

import java.util.Arrays;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * The size as the catalogue's size filter knows it — the same rules as {@code sizeKey} in
 * frontend/src/shared/sizes.ts: spaces trimmed and collapsed, none around «/», letters upper
 * case, 2XL = XXL, every «one size» spelling → «One size».
 */
final class SizeKey {

    static final String ONE_SIZE = "One size";
    private static final Set<String> ONE_SIZE_WORDS = Set.of("onesize", "os", "universal", "універсальний",
        "універсальна", "єдиний");
    private static final Map<String, String> ALIASES = Map.of("2XS", "XXS", "2XL", "XXL", "XXXL", "3XL",
        "XXXXL", "4XL", "XXXXXL", "5XL");
    private static final Locale UKRAINIAN = Locale.forLanguageTag("uk");

    private SizeKey() {}

    static String of(String label) {
        String text = label == null ? "" : label.strip().replaceAll("\\s+", " ").replaceAll("\\s*/\\s*", "/");
        if (text.isEmpty()) {
            return "";
        }
        String compact = text.toLowerCase(UKRAINIAN).replaceAll("[\\s-]", "");
        if (ONE_SIZE_WORDS.contains(compact)) {
            return ONE_SIZE;
        }
        return Arrays.stream(text.toUpperCase(UKRAINIAN).split("/", -1))
            .map(part -> ALIASES.getOrDefault(part, part))
            .collect(Collectors.joining("/"));
    }
}
