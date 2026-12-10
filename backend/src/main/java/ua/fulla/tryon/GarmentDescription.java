package ua.fulla.tryon;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * A short English description of a product for the try-on model's prompt (IDM-VTON's
 * {@code garment_des}, ADR-0030), e.g. «light blue cotton oversized t-shirt». Made offline from
 * the card's Ukrainian name, first colour, material and FULLA category with a small dictionary —
 * no translation service. Words are matched by their stem, so «блакитна», «блакитний» and
 * «блакитне» are all «light blue». What is not in the dictionary is left out; the noun falls
 * back to the category ({@code dresses} → «dress»).
 */
final class GarmentDescription {

    private GarmentDescription() {
    }

    /** Stem → English, checked in this order (longer, more specific stems first). */
    private static final Map<String, String> COLORS = map(
        "темно-син", "navy", "світло-сір", "light grey", "темно-сір", "dark grey", "світло-блакитн", "light blue",
        "чорн", "black", "біл", "white", "сір", "grey", "графіт", "graphite", "блакитн", "light blue",
        "голуб", "light blue", "синь", "blue", "син", "blue", "червон", "red", "бордов", "burgundy",
        "рожев", "pink", "пудров", "powder pink", "зелен", "green", "олив", "olive", "хакі", "khaki",
        "м'ятн", "mint", "мʼятн", "mint", "жовт", "yellow", "гірчичн", "mustard", "помаранчев", "orange",
        "коричнев", "brown", "шоколадн", "chocolate brown", "бежев", "beige", "молочн", "milky white",
        "кремов", "cream", "айвор", "ivory", "фіолетов", "purple", "лавандов", "lavender", "бузков", "lilac",
        "бірюзов", "turquoise", "золот", "gold", "срібл", "silver", "пісочн", "sand", "капучин", "cappuccino",
        "теракот", "terracotta", "екрю", "ecru", "мультиколор", "multicolor");

    private static final Map<String, String> PATTERNS = map(
        "смугаст", "striped", "клітчаст", "checked", "картат", "checked", "квітков", "floral",
        "горошок", "polka dot", "леопард", "leopard print");

    private static final Map<String, String> MATERIALS = map(
        "бавовн", "cotton", "льнян", "linen", "лляна", "linen", "лляний", "linen", "лляне", "linen", "лляні", "linen",
        "льон", "linen", "вовнян", "wool", "вовн", "wool", "кашемір", "cashmere", "шовков", "silk", "шовк", "silk",
        "атлас", "satin", "сатин", "satin", "денім", "denim", "джинсов", "denim", "трикотаж", "knit",
        "в'язан", "knitted", "вʼязан", "knitted", "шкіряна", "leather", "шкіряний", "leather", "шкір", "leather",
        "замш", "suede", "віскоз", "viscose", "поліестер", "polyester", "фліс", "fleece", "велюр", "velour",
        "вельвет", "corduroy", "мусл", "muslin", "шифон", "chiffon", "мереж", "lace", "твід", "tweed");

    private static final Map<String, String> FITS = map(
        "оверсайз", "oversized", "oversize", "oversized", "укорочен", "cropped", "кроп", "cropped",
        "приталена", "fitted", "приталений", "fitted", "максі", "maxi", "міді", "midi", "міні", "mini");

    private static final Map<String, String> NOUNS = map(
        "футболк", "t-shirt", "лонгслів", "long sleeve top", "майк", "tank top", "сорочк", "shirt",
        "блуз", "blouse", "боді", "bodysuit", "світшот", "sweatshirt", "худі", "hoodie", "светр", "sweater",
        "джемпер", "jumper", "кардиган", "cardigan", "водолазк", "turtleneck", "жилет", "vest",
        "жакет", "blazer", "піджак", "blazer", "бомбер", "bomber jacket", "куртк", "jacket", "пуховик",
        "puffer jacket", "пальто", "coat", "тренч", "trench coat", "парка", "parka", "плащ", "raincoat",
        "сукн", "dress", "сукен", "dress", "сарафан", "sundress", "комбінезон", "jumpsuit", "штан", "trousers",
        "брюк", "trousers", "джинс", "jeans", "палацо", "palazzo trousers", "кюлот", "culottes",
        "легінс", "leggings", "лосин", "leggings", "спідниц", "skirt", "шорт", "shorts", "топ", "top");

    private static final Map<String, String> CATEGORY_NOUNS = map(
        "tops", "top", "shirts", "shirt", "knitwear", "sweater", "jackets", "jacket", "outerwear", "coat",
        "dresses", "dress", "skirts", "skirt", "trousers", "trousers", "shorts", "shorts", "jumpsuits", "jumpsuit",
        "suits", "suit", "home", "homewear");

    /** At most this many characters: the prompt stays short. */
    static final int MAX_LENGTH = 80;

    static String of(String name, String color, String material, String category) {
        List<String> words = words(name);
        String colorWord = first(words(color), COLORS);
        if (colorWord == null) {
            colorWord = first(words, COLORS);
        }
        String materialWord = first(words(material), MATERIALS);
        if (materialWord == null) {
            materialWord = first(words, MATERIALS);
        }
        // A word that is a colour, material, pattern or fit is never the noun («джинсова куртка»
        // is a denim jacket, not jeans).
        List<String> nounWords = words.stream()
            .filter(word -> first(List.of(word), COLORS) == null && first(List.of(word), MATERIALS) == null
                && first(List.of(word), PATTERNS) == null && first(List.of(word), FITS) == null)
            .toList();
        String noun = first(nounWords, NOUNS);
        if (noun == null) {
            noun = category == null ? null : CATEGORY_NOUNS.get(category);
        }
        List<String> parts = new ArrayList<>();
        add(parts, colorWord);
        add(parts, first(words, PATTERNS));
        add(parts, materialWord);
        add(parts, first(words, FITS));
        add(parts, noun == null ? "clothing" : noun);
        String text = String.join(" ", parts);
        return text.length() <= MAX_LENGTH ? text : text.substring(0, MAX_LENGTH).strip();
    }

    /** Lower-case words of a text; letters, apostrophes and hyphens only. */
    static List<String> words(String text) {
        List<String> words = new ArrayList<>();
        if (text == null) {
            return words;
        }
        for (String word : text.toLowerCase(Locale.ROOT).replace('’', '\'').split("[^\\p{L}'ʼ-]+")) {
            if (!word.isBlank()) {
                words.add(word);
            }
        }
        return words;
    }

    /** The English of the first word that starts with a known stem (the noun «топ» only whole). */
    private static String first(List<String> words, Map<String, String> dictionary) {
        for (String word : words) {
            for (Map.Entry<String, String> entry : dictionary.entrySet()) {
                if (matches(word, entry.getKey())) {
                    return entry.getValue();
                }
            }
        }
        return null;
    }

    private static boolean matches(String word, String stem) {
        return switch (stem) {
            case "топ" -> word.equals("топ") || word.equals("топи");
            case "син" -> word.startsWith("син") && !word.startsWith("синт");
            default -> word.startsWith(stem);
        };
    }

    private static void add(List<String> parts, String word) {
        if (word != null && !parts.contains(word)) {
            parts.add(word);
        }
    }

    private static Map<String, String> map(String... pairs) {
        Map<String, String> map = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) {
            map.put(pairs[i], pairs[i + 1]);
        }
        return map;
    }
}
