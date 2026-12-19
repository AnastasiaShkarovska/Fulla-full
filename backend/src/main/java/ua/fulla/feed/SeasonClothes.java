package ua.fulla.feed;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Which season a card belongs to ({@code ?season=} of the search). The same rule as the
 * frontend's shared/seasons.ts, over the SAME rules and weights: {@code seasonRules.json} on the
 * classpath, copied by Maven from frontend/src/shared/seasonRules.json (commented in Ukrainian
 * there). Both sides are tested with frontend/src/shared/seasons.examples.json (R-T17).
 * <ul>
 * <li>every rule that matches the card's name, category, composition or description adds its
 * points to the seasons; the brand's own season («Пора року: Осінь») is always kept;</li>
 * <li>a season belongs to the card when its points reach the threshold — winter only without a
 * summer stop sign (sleeveless, linen, shorts…), unless the brand itself said winter;</li>
 * <li>no season at all → the file's fallback.</li>
 * </ul>
 */
final class SeasonClothes {

    private SeasonClothes() {}

    private static final Locale UK = Locale.forLanguageTag("uk");
    private static final String LETTER = "\\p{L}\\p{N}'";

    record Rule(List<String> fields, List<Pattern> patterns, Set<String> categories, Map<Season, Double> points,
            boolean summerStop) {}

    record BrandWord(Pattern pattern, Set<Season> seasons) {}

    record Rules(double threshold, Set<Season> fallback, Pattern brandLine, List<BrandWord> brandWords,
            Map<String, Map<Season, Double>> collectionCodes, List<Rule> rules) {}

    static final Rules RULES = load();

    private static final Pattern COLLECTION_CODE = Pattern.compile(
        "(?<![\\p{L}\\p{N}])(fw|aw|ss)\\s*'?\\d{0,4}(?![\\p{L}])", Pattern.UNICODE_CHARACTER_CLASS);

    /** Every season of a card from its name and category only (no composition, no description). */
    static Set<Season> of(String category, String name) {
        return of(category, name, null, null);
    }

    /** Every season of a card; see the class comment. */
    static Set<Season> of(String category, String name, String material, String description) {
        Score score = score(category, name, material, description);
        Set<Season> own = EnumSet.noneOf(Season.class);
        for (Season season : Season.values()) {
            boolean reached = score.points().get(season) >= RULES.threshold()
                && (season != Season.WINTER || !score.summerStop());
            if (score.brand().contains(season) || reached) {
                own.add(season);
            }
        }
        return own.isEmpty() ? EnumSet.copyOf(RULES.fallback()) : own;
    }

    /** How a card scored: the points of each season, the brand's own seasons, a summer stop sign. */
    record Score(Map<Season, Double> points, Set<Season> brand, boolean summerStop) {}

    static Score score(String category, String name, String material, String description) {
        Map<Season, Double> points = new EnumMap<>(Season.class);
        for (Season season : Season.values()) {
            points.put(season, 0.0);
        }
        Map<String, String> texts = Map.of(
            "name", normalized(name),
            "category", category == null ? "other" : category,
            "material", normalized(material),
            "description", normalized(description));
        // The brand's season: «Пора року: Осінь» guarantees autumn; «Сезон: FW24» is a hint only.
        Set<Season> brand = EnumSet.noneOf(Season.class);
        Matcher line = RULES.brandLine().matcher(texts.get("description"));
        while (line.find()) {
            String value = line.group(1);
            for (BrandWord word : RULES.brandWords()) {
                if (word.pattern().matcher(value).find()) {
                    brand.addAll(word.seasons());
                }
            }
            Matcher code = COLLECTION_CODE.matcher(value);
            if (code.find()) {
                add(points, RULES.collectionCodes().getOrDefault(code.group(1), Map.of()));
            }
        }
        boolean summerStop = false;
        for (Rule rule : RULES.rules()) {
            boolean hit = rule.fields().stream().anyMatch(field -> field.equals("category")
                ? rule.categories().contains(texts.get("category"))
                : rule.patterns().stream().anyMatch(p -> p.matcher(texts.get(field)).find()));
            if (hit) {
                add(points, rule.points());
                summerStop |= rule.summerStop();
            }
        }
        return new Score(points, brand, summerStop);
    }

    /** A value of {@code ?season=} (winter, SUMMER…); null for anything else. */
    static Season ofParam(String value) {
        if (value == null) {
            return null;
        }
        String upper = value.strip().toUpperCase(Locale.ROOT);
        for (Season season : Season.values()) {
            if (season.name().equals(upper)) {
                return season;
            }
        }
        return null;
    }

    private static void add(Map<Season, Double> points, Map<Season, Double> more) {
        more.forEach((season, value) -> points.merge(season, value, Double::sum));
    }

    /** Lower case, one apostrophe: «В’язаний» → «в'язаний». */
    private static String normalized(String text) {
        return text == null ? "" : text.toLowerCase(UK).replaceAll("[’ʼ`]", "'");
    }

    /** A rule word: only at the start of a word; «*» = any letters; «!» at the end = the word ends. */
    static Pattern wordPattern(String word) {
        boolean whole = word.endsWith("!");
        String text = normalized(whole ? word.substring(0, word.length() - 1) : word);
        String body = java.util.Arrays.stream(text.split("\\*", -1)).map(Pattern::quote)
            .collect(Collectors.joining("[" + LETTER + "]*"));
        String end = whole ? "(?![" + LETTER + "])" : "";
        return Pattern.compile("(?<![" + LETTER + "])" + body + end);
    }

    private static Rules load() {
        try (InputStream in = SeasonClothes.class.getResourceAsStream("/seasonRules.json")) {
            if (in == null) {
                throw new IllegalStateException("seasonRules.json is not on the classpath");
            }
            JsonNode root = JsonMapper.builder().build().readTree(in);
            JsonNode brand = root.get("brandSeason");
            List<String> labels = new ArrayList<>();
            brand.get("labels").forEach(label -> labels.add(Pattern.quote(normalized(label.asString()))));
            Pattern brandLine = Pattern.compile("^\\s*(?:" + String.join("|", labels) + ")\\s*:\\s*(.+)$",
                Pattern.MULTILINE | Pattern.UNICODE_CHARACTER_CLASS);
            List<BrandWord> brandWords = new ArrayList<>();
            brand.get("words").properties().forEach(entry ->
                brandWords.add(new BrandWord(wordPattern(entry.getKey()), seasons(entry.getValue()))));
            Map<String, Map<Season, Double>> codes = new java.util.HashMap<>();
            brand.get("collectionCodes").properties().forEach(entry -> {
                if (entry.getValue().isObject()) {
                    codes.put(entry.getKey(), points(entry.getValue()));
                }
            });
            List<Rule> rules = new ArrayList<>();
            for (JsonNode rule : root.get("rules")) {
                List<String> fields = new ArrayList<>();
                rule.get("fields").forEach(field -> fields.add(field.asString()));
                List<Pattern> patterns = new ArrayList<>();
                if (rule.has("words")) {
                    rule.get("words").forEach(word -> patterns.add(wordPattern(word.asString())));
                }
                Set<String> categories = new java.util.HashSet<>();
                if (rule.has("categories")) {
                    rule.get("categories").forEach(cat -> categories.add(cat.asString()));
                }
                rules.add(new Rule(fields, patterns, categories, points(rule.get("points")),
                    rule.has("summerStop") && rule.get("summerStop").asBoolean()));
            }
            return new Rules(root.get("threshold").asDouble(), seasons(root.get("fallback")), brandLine,
                brandWords, codes, rules);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static Set<Season> seasons(JsonNode array) {
        Set<Season> seasons = EnumSet.noneOf(Season.class);
        array.forEach(value -> seasons.add(Season.valueOf(value.asString())));
        return seasons;
    }

    private static Map<Season, Double> points(JsonNode object) {
        Map<Season, Double> points = new EnumMap<>(Season.class);
        object.properties().forEach(entry -> points.put(Season.valueOf(entry.getKey()), entry.getValue().asDouble()));
        return points;
    }
}
