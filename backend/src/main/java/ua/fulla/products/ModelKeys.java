package ua.fulla.products;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * {@code products.model_key} (colour switching on the open card): the key that links the cards
 * of one model in different colours, within one owner (a brand or a source brand).
 *
 * <ul>
 *   <li>{@code g:<id>}: the demo import split one product of its source into one card per colour
 *       ({@link #group});</li>
 *   <li>{@code n:<name>}: a card with exactly one colour whose name names that colour; the key is
 *       the name without the colour word, in lower case ({@link #nameKey}). «Жіноча бавовняна
 *       футболка чорна» (чорний) and «… біла» (білий) of one brand share
 *       {@code n:жіноча бавовняна футболка}.</li>
 * </ul>
 *
 * A key alone is not a model: FeedRepository makes one only of two or more cards of the owner
 * with that key and different colours, so three «… бежева» of one brand (three different models
 * with the same name) are never mixed up.
 */
public final class ModelKeys {

    private static final Logger log = LoggerFactory.getLogger(ModelKeys.class);
    private static final JsonMapper JSON = JsonMapper.builder().build();
    static final String GROUP_PREFIX = "g:";
    static final String NAME_PREFIX = "n:";
    private static final int MAX = 255;

    private ModelKeys() {}

    /** The key of a source product split into one card per colour. */
    public static String group(String sourceProductId) {
        String key = GROUP_PREFIX + sourceProductId;
        return key.length() > MAX ? null : key;
    }

    /**
     * {@code n:<name without the colour word>} for a card with exactly one colour whose name
     * contains a form of it («чорна», «чорний», «чорні» for «чорний»; «світло-коричнева» for
     * «світло-коричневий»); null otherwise.
     */
    public static String nameKey(String name, List<String> colorNames) {
        if (name == null || colorNames == null || colorNames.size() != 1 || colorNames.getFirst() == null) {
            return null;
        }
        String color = colorNames.getFirst().strip().toLowerCase(Locale.ROOT);
        if (color.isEmpty()) {
            return null;
        }
        List<String> kept = new ArrayList<>();
        boolean removed = false;
        for (String token : name.strip().split("\\s+")) {
            if (isColorWord(token, color)) {
                removed = true;
            } else {
                kept.add(token.toLowerCase(Locale.ROOT));
            }
        }
        if (!removed || kept.isEmpty()) {
            return null;
        }
        String rest = String.join(" ", kept).replaceAll("[\\s,.;:–—-]+$", "").strip();
        if (rest.isEmpty()) {
            return null;
        }
        String key = NAME_PREFIX + rest;
        return key.length() > MAX ? key.substring(0, MAX) : key;
    }

    /** {@link #nameKey(String, List)} with the colours as stored ({@code [{"name":…,"hex":…}]}). */
    static String nameKey(String name, String colorsJson) {
        return nameKey(name, colorNames(colorsJson));
    }

    /** The colour names of {@code products.colors}; empty for null or broken JSON. */
    static List<String> colorNames(String colorsJson) {
        List<String> names = new ArrayList<>();
        if (colorsJson == null || colorsJson.isBlank()) {
            return names;
        }
        try {
            for (JsonNode color : JSON.readTree(colorsJson)) {
                JsonNode name = color.get("name");
                if (name != null && name.isString() && !name.asString().isBlank()) {
                    names.add(name.asString());
                }
            }
        } catch (RuntimeException e) {
            return List.of();
        }
        return names;
    }

    /**
     * A word of the name that is a form of the colour: Ukrainian colour adjectives change their
     * ending («чорний» → «чорна», «чорне», «чорні»), so an adjective's stem without «-ий» / «-ій»
     * is compared, with at most four more letters («золотий» → «золотава»). Quotes and commas
     * around the word don't count.
     */
    static boolean isColorWord(String token, String color) {
        String word = token.toLowerCase(Locale.ROOT).replaceAll("^[^\\p{L}]+|[^\\p{L}]+$", "");
        if (word.isEmpty()) {
            return false;
        }
        String stem = color.endsWith("ий") || color.endsWith("ій") ? color.substring(0, color.length() - 2) : color;
        return stem.length() >= 3 && word.startsWith(stem) && word.length() - stem.length() <= 4;
    }

    /** The 'n:' key of every card that has no 'g:' key (plain JDBC, inside Flyway). */
    public static int backfill(Connection connection) throws SQLException {
        int count = 0;
        try (PreparedStatement select = connection.prepareStatement(
                 "SELECT id, name, colors::text AS colors FROM products WHERE model_key IS NULL");
             PreparedStatement update = connection.prepareStatement(
                 "UPDATE products SET model_key = ? WHERE id = ? AND model_key IS NULL");
             ResultSet rows = select.executeQuery()) {
            while (rows.next()) {
                String key = nameKey(rows.getString("name"), rows.getString("colors"));
                if (key != null) {
                    update.setString(1, key);
                    update.setObject(2, rows.getObject("id", UUID.class));
                    update.addBatch();
                    count++;
                }
            }
            update.executeBatch();
        }
        log.info("Model keys by name set for {} cards", count);
        return count;
    }
}
