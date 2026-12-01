package ua.fulla.common;

import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The small synonym dictionary of the product search (ADR-0025). Each group is words that mean
 * the same item to a buyer; a query word that starts a word of a group also looks for the rest
 * of the group. To add a word or a group, add it here (lower case, any script) — nothing else
 * changes. The category words give every card its category's names in the index, so «худі»
 * finds a «Світшот оверсайз» of category knitwear.
 */
public final class SearchSynonyms {

    /** Groups of words that mean the same; lower case. */
    static final List<List<String>> GROUPS = List.of(
        List.of("худі", "худи", "толстовка", "толстовки", "hoodie", "hoody", "світшот", "свитшот", "sweatshirt"),
        List.of("джинси", "джинсы", "jeans", "denim", "деним", "денім"),
        List.of("сукня", "сукні", "сукню", "плаття", "платье", "dress", "dresses"),
        List.of("футболка", "футболки", "tshirt", "tee", "майка", "майки"),
        List.of("куртка", "куртки", "пуховик", "пуховики", "jacket", "парка", "бомбер", "вітровка", "ветровка"),
        List.of("пальто", "coat", "тренч", "trench"),
        List.of("штани", "брюки", "trousers", "pants", "палаццо"),
        List.of("спідниця", "спідниці", "юбка", "skirt"),
        List.of("сорочка", "сорочки", "рубашка", "блуза", "блузка", "shirt", "blouse"),
        List.of("светр", "светри", "свитер", "джемпер", "кардиган", "sweater", "jumper", "cardigan", "лонгслів"),
        List.of("шорти", "шорты", "shorts"),
        List.of("піджак", "жакет", "пиджак", "blazer"),
        List.of("костюм", "комплект", "suit", "set"),
        List.of("комбінезон", "комбинезон", "jumpsuit", "overall"),
        List.of("білизна", "белье", "lingerie", "піжама", "пижама", "pyjamas", "халат"),
        List.of("топ", "top", "кроп", "crop"));

    /** Words of each category (frontend shared/categories.ts keys), for the index. */
    static final Map<String, List<String>> CATEGORY_WORDS = Map.ofEntries(
        Map.entry("tops", List.of("футболки", "топи", "футболка", "топ", "майка", "tshirt", "top")),
        Map.entry("shirts", List.of("сорочки", "блузи", "сорочка", "блуза", "shirt", "blouse")),
        Map.entry("knitwear", List.of("светри", "худі", "світшоти", "светр", "кардиган", "джемпер", "hoodie", "sweater")),
        Map.entry("dresses", List.of("сукні", "сукня", "плаття", "dress")),
        Map.entry("skirts", List.of("спідниці", "спідниця", "skirt")),
        Map.entry("trousers", List.of("штани", "джинси", "брюки", "jeans", "trousers", "pants")),
        Map.entry("shorts", List.of("шорти", "shorts")),
        Map.entry("jackets", List.of("піджаки", "жакети", "піджак", "жакет", "blazer")),
        Map.entry("outerwear", List.of("верхній", "пальта", "пальто", "куртки", "куртка", "пуховик", "coat", "jacket")),
        Map.entry("suits", List.of("костюми", "комплекти", "костюм", "комплект", "suit")),
        Map.entry("jumpsuits", List.of("комбінезони", "комбінезон", "jumpsuit")),
        Map.entry("home", List.of("білизна", "домашній", "піжама", "халат", "lingerie")),
        Map.entry("other", List.of()));

    private static final Map<String, Set<String>> BY_WORD = new HashMap<>();

    static {
        for (List<String> group : GROUPS) {
            Set<String> normalized = new LinkedHashSet<>();
            for (String word : group) {
                normalized.addAll(SearchText.words(word));
            }
            for (String word : normalized) {
                BY_WORD.computeIfAbsent(word, k -> new LinkedHashSet<>()).addAll(normalized);
            }
        }
    }

    private SearchSynonyms() {}

    /**
     * The words a normalised query word also stands for: the groups of every dictionary word it
     * starts (at least 3 letters, so «ху» doesn't pull in every group), itself first.
     */
    public static Set<String> expand(String word) {
        Set<String> result = new LinkedHashSet<>();
        result.add(word);
        if (word.length() < 3) {
            return result;
        }
        BY_WORD.forEach((dictionaryWord, group) -> {
            if (dictionaryWord.startsWith(word) || word.startsWith(dictionaryWord)) {
                result.addAll(group);
            }
        });
        return result;
    }

    /** The words of a category key for the index; empty for an unknown key. */
    public static List<String> categoryWords(String categoryKey) {
        return CATEGORY_WORDS.getOrDefault(categoryKey, List.of());
    }

    /** Category keys one of whose words starts with the normalised word (≥ 3 letters). */
    public static List<String> categoriesFor(String word) {
        if (word.length() < 3) {
            return List.of();
        }
        return CATEGORY_WORDS.entrySet().stream()
            .filter(entry -> entry.getValue().stream()
                .flatMap(w -> SearchText.words(w).stream())
                .anyMatch(w -> w.startsWith(word) || (word.length() >= 4 && word.startsWith(w))))
            .map(Map.Entry::getKey)
            .sorted()
            .toList();
    }
}
