package ua.fulla.catalogimport;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import ua.fulla.products.ProductCategory;

/**
 * The category names of the CSV template are the names the cabinet shows: the same list as
 * {@code categoryLabels} in frontend/src/shared/messages.uk.ts, in the same order.
 */
class CsvCategoriesTest {

    static final Path MESSAGES = Path.of("..", "frontend", "src", "shared", "messages.uk.ts");

    @Test
    void namesAreTheFrontendCategoryLabels() throws Exception {
        String source = Files.readString(MESSAGES);
        Matcher block = Pattern.compile("export const categoryLabels[^{]*\\{([^}]*)\\}").matcher(source);
        assertThat(block.find()).isTrue();
        Map<String, String> frontend = new LinkedHashMap<>();
        Matcher entry = Pattern.compile("(\\w+):\\s*\"([^\"]*)\"").matcher(block.group(1));
        while (entry.find()) {
            frontend.put(entry.group(1), entry.group(2));
        }

        Map<String, String> backend = new LinkedHashMap<>();
        CsvCategories.NAMES.forEach((category, name) -> backend.put(category.key(), name));
        assertThat(backend).containsExactlyEntriesOf(frontend);
        assertThat(backend.keySet()).containsExactlyElementsOf(ProductCategory.keys());
    }

    @Test
    void everyNameFindsItsCategory() {
        CsvCategories.NAMES.forEach((category, name) ->
            assertThat(CsvCategories.find(name)).contains(category));
    }
}
