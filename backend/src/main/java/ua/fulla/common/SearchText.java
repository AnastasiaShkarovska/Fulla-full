package ua.fulla.common;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Text rules of the product search (ADR-0025), shared by the search index (products) and the
 * queries (feed): one normalised spelling, a Latin «skeleton» that makes Cyrillic and Latin
 * spellings of a name meet («гепур» = Gepur, «гуня» = Gunia), and trigram similarity like
 * PostgreSQL's pg_trgm for comparing short names in Java.
 */
public final class SearchText {

    private static final Locale UKRAINIAN = Locale.forLanguageTag("uk");
    /** Every apostrophe the sources and keyboards use: they are dropped (ʼ ’ ' ` ´ ‘ ′). */
    private static final Pattern APOSTROPHES = Pattern.compile("['’‘ʼ‛`´′ʹ]");
    private static final Pattern NOT_WORD = Pattern.compile("[^\\p{L}\\p{N}]+");
    private static final Pattern COMBINING = Pattern.compile("\\p{M}+");

    /** Cyrillic → Latin, one choice per letter (the skeleton rules below even out the rest). */
    private static final Map<Character, String> CYRILLIC = Map.ofEntries(
        Map.entry('а', "a"), Map.entry('б', "b"), Map.entry('в', "v"), Map.entry('г', "h"), Map.entry('ґ', "g"),
        Map.entry('д', "d"), Map.entry('е', "e"), Map.entry('є', "ye"), Map.entry('ж', "zh"), Map.entry('з', "z"),
        Map.entry('и', "y"), Map.entry('і', "i"), Map.entry('ї', "yi"), Map.entry('й', "y"), Map.entry('к', "k"),
        Map.entry('л', "l"), Map.entry('м', "m"), Map.entry('н', "n"), Map.entry('о', "o"), Map.entry('п', "p"),
        Map.entry('р', "r"), Map.entry('с', "s"), Map.entry('т', "t"), Map.entry('у', "u"), Map.entry('ф', "f"),
        Map.entry('х', "kh"), Map.entry('ц', "ts"), Map.entry('ч', "ch"), Map.entry('ш', "sh"), Map.entry('щ', "shch"),
        Map.entry('ь', ""), Map.entry('ю', "yu"), Map.entry('я', "ya"), Map.entry('ы', "y"), Map.entry('э', "e"),
        Map.entry('ё', "yo"), Map.entry('ъ', ""));

    private SearchText() {}

    /**
     * Lower case (Ukrainian rules), apostrophes dropped, accents of Latin letters dropped (é → e;
     * й, ї stay what they are), every other non-letter/digit a space, spaces collapsed.
     */
    public static String normalize(String text) {
        if (text == null) {
            return "";
        }
        String lower = APOSTROPHES.matcher(text).replaceAll("").toLowerCase(UKRAINIAN);
        StringBuilder result = new StringBuilder(lower.length());
        for (int i = 0; i < lower.length(); i++) {
            char c = lower.charAt(i);
            if (c > 0x7F && c < 0x0250 && Character.isLetter(c)) {
                // A Latin letter with an accent: its base letter.
                result.append(COMBINING.matcher(Normalizer.normalize(String.valueOf(c), Normalizer.Form.NFD))
                    .replaceAll(""));
            } else {
                result.append(c);
            }
        }
        return NOT_WORD.matcher(result).replaceAll(" ").strip();
    }

    /** The words of {@link #normalize}, each once, in order. */
    public static List<String> words(String text) {
        String normalized = normalize(text);
        if (normalized.isEmpty()) {
            return List.of();
        }
        return List.copyOf(new LinkedHashSet<>(List.of(normalized.split(" "))));
    }

    /**
     * The Latin skeleton of a normalised word or phrase: Cyrillic letters transliterated, then the
     * spellings that transliterations disagree on made one (kh/h/g → g, ya/ia, y/i, ts/c, w/v,
     * ph/f, double letters once). Lossy on purpose: only for matching, never shown.
     */
    public static String skeleton(String normalized) {
        StringBuilder latin = new StringBuilder(normalized.length() + 8);
        for (int i = 0; i < normalized.length(); i++) {
            char c = normalized.charAt(i);
            String mapped = CYRILLIC.get(c);
            latin.append(mapped != null ? mapped : String.valueOf(c));
        }
        String s = latin.toString()
            .replace("shch", "sc").replace("kh", "g").replace("zh", "j").replace("ch", "c").replace("sh", "s")
            .replace("ts", "c").replace("ph", "f").replace("ck", "k").replace("w", "v").replace("x", "ks")
            .replace("ya", "ia").replace("yu", "iu").replace("ye", "ie").replace("yi", "i").replace("yo", "io")
            .replace("h", "g").replace("y", "i").replace("q", "k");
        StringBuilder once = new StringBuilder(s.length());
        for (int i = 0; i < s.length(); i++) {
            if (i == 0 || s.charAt(i) != s.charAt(i - 1) || !Character.isLetter(s.charAt(i))) {
                once.append(s.charAt(i));
            }
        }
        return once.toString();
    }

    /** True when the text has a letter of the Cyrillic script. */
    public static boolean hasCyrillic(String text) {
        return text.chars().anyMatch(c -> Character.UnicodeScript.of(c) == Character.UnicodeScript.CYRILLIC);
    }

    /**
     * pg_trgm's similarity of two strings: shared trigrams / all trigrams, each word padded with
     * two spaces in front and one after. 0 … 1.
     */
    public static double similarity(String a, String b) {
        Set<String> ta = trigrams(a);
        Set<String> tb = trigrams(b);
        if (ta.isEmpty() || tb.isEmpty()) {
            return 0;
        }
        Set<String> common = new HashSet<>(ta);
        common.retainAll(tb);
        return (double) common.size() / (ta.size() + tb.size() - common.size());
    }

    static Set<String> trigrams(String text) {
        Set<String> result = new HashSet<>();
        for (String word : NOT_WORD.split(text)) {
            if (word.isEmpty()) {
                continue;
            }
            String padded = "  " + word + " ";
            for (int i = 0; i + 3 <= padded.length(); i++) {
                result.add(padded.substring(i, i + 3));
            }
        }
        return result;
    }

    /** The words as tsquery-safe lexemes: letters and digits only (never an operator). */
    public static List<String> lexemes(List<String> words) {
        List<String> result = new ArrayList<>();
        for (String word : words) {
            String clean = NOT_WORD.matcher(word).replaceAll("");
            if (!clean.isEmpty()) {
                result.add(clean);
            }
        }
        return result;
    }
}
