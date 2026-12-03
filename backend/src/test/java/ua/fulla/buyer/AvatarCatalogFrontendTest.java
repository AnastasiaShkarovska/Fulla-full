package ua.fulla.buyer;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/**
 * Every item of the frontend's wardrobe (frontend/src/shared/avatar/wardrobe.ts, the catalogue
 * the page shows) is in AvatarCatalog with the same ID and slot, and nothing else is: an item
 * added on one side only fails here, not as «Не вдалося зберегти вбрання» in the browser.
 * Read from the source file itself, so the shared examples file cannot hide a gap.
 */
class AvatarCatalogFrontendTest {

    static final Path WARDROBE_TS = Path.of("..", "frontend", "src", "shared", "avatar", "wardrobe.ts");

    /** An entry of WARDROBE: `id: "…",` followed by `slot: "…",`. */
    static final Pattern ENTRY = Pattern.compile("^\\s*id: \"([^\"]+)\",\\s*\\n\\s*slot: \"([^\"]+)\",", Pattern.MULTILINE);

    static Map<String, String> frontendItems() throws IOException {
        Matcher matcher = ENTRY.matcher(Files.readString(WARDROBE_TS));
        Map<String, String> items = new LinkedHashMap<>();
        while (matcher.find()) {
            items.put(matcher.group(1), matcher.group(2));
        }
        return items;
    }

    @Test
    void everyFrontendItemIsInTheBackendCatalogueWithTheSameSlot() throws IOException {
        Map<String, String> frontend = frontendItems();
        // the file was really read (16 items on 2026-12-03)
        assertThat(frontend).hasSizeGreaterThanOrEqualTo(16);
        frontend.forEach((id, slot) -> assertThat(AvatarCatalog.SLOTS)
            .as("wardrobe.ts item %s must be in AvatarCatalog.java", id)
            .containsEntry(id, slot));
        assertThat(AvatarCatalog.SLOTS)
            .as("AvatarCatalog.java has no item the page does not show")
            .isEqualTo(frontend);
    }

    @Test
    void everyFrontendItemCanBeWornAloneOnTheBackend() throws IOException {
        for (String id : frontendItems().keySet()) {
            assertThat(AvatarCatalog.problem(java.util.List.of(id))).as(id).isNull();
        }
    }
}
