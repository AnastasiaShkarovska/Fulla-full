package ua.fulla.reviews;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

/**
 * The simple swear-word filter of product reviews: the roots of {@code reviews/banned-words.txt};
 * a word of the text that starts with one of them rejects the text. Deliberately simple (no
 * moderation service): a brand can still report a review (status hidden).
 */
@Component
class ReviewTextFilter {

    private static final Pattern WORDS = Pattern.compile("[^\\p{L}']+");

    private final List<String> roots;

    ReviewTextFilter() {
        this(load());
    }

    ReviewTextFilter(List<String> roots) {
        this.roots = List.copyOf(roots);
    }

    /** True when a word of the text starts with a banned root (any letter case). */
    boolean rejects(String text) {
        for (String word : WORDS.split(text.toLowerCase(Locale.ROOT))) {
            String plain = word.replace("'", "");
            for (String root : roots) {
                if (plain.startsWith(root)) {
                    return true;
                }
            }
        }
        return false;
    }

    private static List<String> load() {
        try (InputStream in = ReviewTextFilter.class.getResourceAsStream("/reviews/banned-words.txt")) {
            if (in == null) {
                throw new IllegalStateException("reviews/banned-words.txt is missing");
            }
            return new String(in.readAllBytes(), StandardCharsets.UTF_8).lines()
                .map(String::strip)
                .filter(line -> !line.isEmpty() && !line.startsWith("#"))
                .map(line -> line.toLowerCase(Locale.ROOT))
                .toList();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
