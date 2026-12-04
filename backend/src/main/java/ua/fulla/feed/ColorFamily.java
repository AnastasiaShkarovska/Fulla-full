package ua.fulla.feed;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * «Колір» of the filter panel: FULLA's fixed list of colours and the dictionary that maps a
 * brand's free-text colour name («молочний», «білий меланж», «Navy», «темно-синій»…) to ONE of
 * them — the same rules as {@code colorKeyOf} in frontend/src/shared/colors.ts, tested on the
 * same examples (frontend/src/shared/colors.examples.json, R-T17). A name the dictionary does not
 * know gives {@code null}: the card is never matched by a colour, but it is not lost.
 */
final class ColorFamily {

    /** The base colours, then the shades of «Більше кольорів», in the panel's order. */
    static final List<String> KEYS = List.of("white", "black", "gray", "beige", "brown", "blue", "green", "red",
        "pink", "milky", "cream", "sand", "light-blue", "navy", "olive", "khaki", "mint", "burgundy", "powder",
        "yellow", "mustard", "orange", "terracotta", "purple", "lavender", "multicolor", "metallic");

    /** A base colour includes its shades; a shade finds only itself; brown has no terracotta. */
    static final Map<String, List<String>> SHADES = Map.of(
        "white", List.of("milky", "cream"),
        "blue", List.of("light-blue", "navy"),
        "green", List.of("olive", "khaki", "mint"),
        "red", List.of("burgundy"),
        "pink", List.of("powder"),
        "beige", List.of("sand"));

    private record Entry(String key, List<String> words) {}

    /** Phrases that are one colour as a whole, anywhere in the name; checked first. */
    private static final List<Entry> PHRASES = List.of(
        new Entry("multicolor", List.of("чорно-біл", "біло-чорн", "black/white", "black & white", "black and white")),
        new Entry("navy", List.of("темно-син", "темно син", "dark blue", "dark-blue", "navy")),
        new Entry("light-blue", List.of("світло-син", "світло син", "light blue", "light-blue", "sky blue",
            "baby blue")),
        new Entry("milky", List.of("off-white", "off white")));

    /** One word → one colour by its beginning; the first entry whose stem starts the word wins. */
    private static final List<Entry> STEMS = List.of(
        new Entry("multicolor", List.of("мульти", "комбінов", "multi", "принт", "print", "різнокол", "кольоров", "леопард",
            "leopard", "камуфл", "camo", "смуж", "stripe", "клітин", "квітков", "floral")),
        new Entry("metallic", List.of("метал", "metal", "сріб", "silver", "серебр", "золот", "gold", "бронз",
            "bronze")),
        new Entry("navy", List.of("нейві", "індиго", "indigo")),
        new Entry("light-blue", List.of("блакит", "голуб", "небесн", "аква", "aqua")),
        new Entry("burgundy", List.of("бордо", "бургунд", "бордов", "burgundy", "bordeaux", "винн", "wine", "марсал",
            "marsala", "maroon", "вишнев", "cherry")),
        new Entry("powder", List.of("пудр", "powder", "blush", "пильн")),
        new Entry("terracotta", List.of("теракот", "terracotta", "цегл", "brick", "іржав", "rust")),
        new Entry("mustard", List.of("гірчич", "mustard", "охр", "ochre")),
        new Entry("olive", List.of("олив", "olive")),
        new Entry("khaki", List.of("хакі", "хаки", "khaki")),
        new Entry("mint", List.of("м'ят", "мят", "mint", "ментол")),
        new Entry("lavender", List.of("лаванд", "lavender", "бузков", "lilac", "лілов")),
        new Entry("purple", List.of("фіолет", "фиолет", "purple", "violet", "сливов", "plum", "баклажан")),
        new Entry("milky", List.of("молочн", "milk", "екрю", "ecru", "айворі", "ivory")),
        new Entry("cream", List.of("кремов", "крем", "cream", "ваніл", "vanilla")),
        new Entry("sand", List.of("пісоч", "пісок", "sand")),
        new Entry("orange", List.of("помаранч", "оранж", "orange", "корал", "coral", "персиков", "peach")),
        new Entry("yellow", List.of("жовт", "желт", "yellow", "лимон", "lemon")),
        new Entry("gray", List.of("сір", "попеляст", "сер", "grey", "gray", "графіт", "graphite", "антрацит", "anthracite",
            "асфальт", "сталев")),
        new Entry("white", List.of("біл", "бел", "white")),
        new Entry("black", List.of("чорн", "черн", "black")),
        new Entry("beige", List.of("беж", "beige", "camel", "кемел", "тауп", "taupe", "капучин", "нюд", "nude",
            "тілесн")),
        new Entry("brown", List.of("коричн", "brown", "шоколад", "chocolate", "мокко", "mocha", "кав", "coffee",
            "каштан", "горіх")),
        new Entry("blue", List.of("син", "blue", "електрик", "кобальт", "cobalt", "джинс", "denim", "волошк")),
        new Entry("green", List.of("зелен", "green", "смарагд", "emerald", "пляшков", "лайм", "lime")),
        new Entry("red", List.of("червон", "красн", "red", "scarlet", "алий")),
        new Entry("pink", List.of("рожев", "розов", "pink", "rose", "фукс", "fuchsia", "малинов")));

    private static final Locale UKRAINIAN = Locale.forLanguageTag("uk");

    private ColorFamily() {}

    /** Lower case, one kind of apostrophe, single spaces. */
    static String normalize(String name) {
        return name == null ? "" : name.toLowerCase(UKRAINIAN)
            .replaceAll("[’ʼ`‘]", "'")
            .replace('ё', 'е')
            .replaceAll("\\s+", " ")
            .strip();
    }

    /**
     * The colour of the list a brand's colour name means, or {@code null}. A phrase anywhere in
     * the name first; then the words from the last one back («сіро-зелений» is green).
     */
    static String of(String name) {
        String text = normalize(name);
        if (text.isEmpty()) {
            return null;
        }
        for (Entry entry : PHRASES) {
            if (entry.words().stream().anyMatch(text::contains)) {
                return entry.key();
            }
        }
        List<String> words = new ArrayList<>();
        for (String word : text.split("[\\s\\-/,&+()]+")) {
            if (!word.isEmpty()) {
                words.add(word);
            }
        }
        for (int i = words.size() - 1; i >= 0; i--) {
            String word = words.get(i);
            for (Entry entry : STEMS) {
                if (entry.words().stream().anyMatch(word::startsWith)) {
                    return entry.key();
                }
            }
        }
        return null;
    }

    /**
     * A {@code ?color=} value: a key of the list as it is; else a colour name (any case) through
     * the dictionary; {@code null} when it means none.
     */
    static String ofParam(String value) {
        String text = normalize(value);
        return KEYS.contains(text) ? text : of(text);
    }

    /** What a chosen colour finds: itself and, for a base colour, its shades. */
    static List<String> matching(String key) {
        List<String> keys = new ArrayList<>();
        keys.add(key);
        keys.addAll(SHADES.getOrDefault(key, List.of()));
        return keys;
    }

    /** The chosen colours with the shades they include. */
    static Set<String> expand(Set<String> selected) {
        Set<String> wanted = new LinkedHashSet<>();
        selected.forEach(key -> wanted.addAll(matching(key)));
        return wanted;
    }
}
