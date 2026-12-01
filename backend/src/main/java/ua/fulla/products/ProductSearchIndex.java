package ua.fulla.products;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import ua.fulla.common.SearchSynonyms;
import ua.fulla.common.SearchText;

/**
 * The search columns of a card (ADR-0025, data-model.md §3.3): {@code search_vector}, weighted
 * A — the name (and its Latin skeleton), B — the category's names, C — colours and material,
 * D — the description; and {@code search_text}, the normalised name, skeleton, category words,
 * colours and material for trigram matching of misspelt words. The brand and the collection are
 * not in the card (INV-03): the search matches them at query time. Written by
 * {@link ProductRepository} after every change of these fields; filled once for the existing
 * cards by the Java migration V20261211_1210.
 */
public final class ProductSearchIndex {

    private static final Logger log = LoggerFactory.getLogger(ProductSearchIndex.class);
    private static final JsonMapper JSON = JsonMapper.builder().build();
    static final int DESCRIPTION_MAX = 3000;

    /** The four weighted parts and the trigram text of one card. */
    record Document(String a, String b, String c, String d, String text) {}

    /** The statement that writes a card's search columns (parameters: a, b, c, d, text, id). */
    static final String UPDATE_SQL = """
        UPDATE products SET
            search_vector = setweight(to_tsvector('simple', ?), 'A') || setweight(to_tsvector('simple', ?), 'B')
                         || setweight(to_tsvector('simple', ?), 'C') || setweight(to_tsvector('simple', ?), 'D'),
            search_text = ?
        WHERE id = ?
        """;

    static final String SELECT_SQL = "SELECT id, name, category, colors::text AS colors, material, description FROM products";

    private ProductSearchIndex() {}

    static Document document(String name, String category, String colorsJson, String material, String description) {
        String normalizedName = SearchText.normalize(name);
        Set<String> a = new LinkedHashSet<>(SearchText.words(name));
        for (String word : SearchText.words(name)) {
            a.add(SearchText.skeleton(word));
        }
        List<String> b = new ArrayList<>();
        for (String word : SearchSynonyms.categoryWords(category)) {
            b.addAll(SearchText.words(word));
        }
        List<String> colors = colorNames(colorsJson);
        String c = SearchText.normalize(String.join(" ", colors) + " " + (material == null ? "" : material));
        String d = SearchText.normalize(description == null ? ""
            : description.length() > DESCRIPTION_MAX ? description.substring(0, DESCRIPTION_MAX) : description);
        String text = String.join(" ", normalizedName, SearchText.skeleton(normalizedName), String.join(" ", b), c).strip();
        return new Document(String.join(" ", a), String.join(" ", b), c, d, text);
    }

    private static List<String> colorNames(String colorsJson) {
        List<String> names = new ArrayList<>();
        if (colorsJson == null || colorsJson.isBlank()) {
            return names;
        }
        for (JsonNode color : JSON.readTree(colorsJson)) {
            JsonNode name = color.get("name");
            if (name != null && name.isString()) {
                names.add(name.asString());
            }
        }
        return names;
    }

    /** Fills the search columns of every card that has none (or all, with {@code all}). Plain JDBC. */
    public static int backfill(Connection connection, boolean all) throws SQLException {
        int count = 0;
        try (PreparedStatement select = connection.prepareStatement(
                 SELECT_SQL + (all ? "" : " WHERE search_text IS NULL"));
             PreparedStatement update = connection.prepareStatement(UPDATE_SQL);
             ResultSet rows = select.executeQuery()) {
            while (rows.next()) {
                Document doc = document(rows.getString("name"), rows.getString("category"), rows.getString("colors"),
                    rows.getString("material"), rows.getString("description"));
                bind(update, doc, rows.getObject("id", UUID.class));
                update.addBatch();
                if (++count % 500 == 0) {
                    update.executeBatch();
                }
            }
            update.executeBatch();
        }
        log.info("Search columns filled for {} cards", count);
        return count;
    }

    static void bind(PreparedStatement update, Document doc, UUID id) throws SQLException {
        update.setString(1, doc.a());
        update.setString(2, doc.b());
        update.setString(3, doc.c());
        update.setString(4, doc.d());
        update.setString(5, doc.text());
        update.setObject(6, id);
    }
}
