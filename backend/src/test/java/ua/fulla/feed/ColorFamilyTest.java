package ua.fulla.feed;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import tools.jackson.databind.json.JsonMapper;

/**
 * ColorFamily on the examples shared with the frontend (frontend/src/shared/colors.examples.json,
 * R-T17): the catalogue filters colours in the browser and the search on the server by the same
 * dictionary.
 */
class ColorFamilyTest {

    record Example(String name, String color) {}

    record ExamplesFile(List<Example> names) {}

    /** Maven runs the tests in backend/, so the frontend is one level up. */
    private static final ExamplesFile EXAMPLES = read();

    private static ExamplesFile read() {
        try {
            String json = Files.readString(Path.of("..", "frontend", "src", "shared", "colors.examples.json"));
            return JsonMapper.builder().build().readValue(json, ExamplesFile.class);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    static Stream<Example> names() {
        return EXAMPLES.names().stream();
    }

    @ParameterizedTest(name = "«{0}»")
    @MethodSource("names")
    void sameColourAsTheFrontend(Example example) {
        assertThat(ColorFamily.of(example.name())).isEqualTo(example.color());
    }

    @Test
    void everyColourHasExamples() {
        for (String key : ColorFamily.KEYS) {
            assertThat(EXAMPLES.names().stream().filter(e -> key.equals(e.color())).count()).as(key)
                .isGreaterThanOrEqualTo(3);
        }
    }

    @Test
    void baseColoursIncludeTheirShades() {
        assertThat(ColorFamily.matching("blue")).containsExactly("blue", "light-blue", "navy");
        assertThat(ColorFamily.matching("white")).containsExactly("white", "milky", "cream");
        assertThat(ColorFamily.matching("green")).containsExactly("green", "olive", "khaki", "mint");
        assertThat(ColorFamily.matching("brown")).containsExactly("brown");
        assertThat(ColorFamily.matching("navy")).containsExactly("navy");
        assertThat(ColorFamily.expand(Set.of("red", "pink"))).containsExactlyInAnyOrder("red", "burgundy", "pink",
            "powder");
    }

    @Test
    void paramsAreKeysOrNames() {
        assertThat(ColorFamily.ofParam("light-blue")).isEqualTo("light-blue");
        assertThat(ColorFamily.ofParam("Бежевий")).isEqualTo("beige");
        assertThat(ColorFamily.ofParam("no-such-colour")).isNull();
    }
}
