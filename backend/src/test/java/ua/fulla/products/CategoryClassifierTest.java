package ua.fulla.products;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import tools.jackson.databind.json.JsonMapper;

/**
 * CategoryClassifier (ADR-0019) on the examples shared with the frontend
 * (frontend/src/shared/categories.examples.json, R-T17): the form's preselected category and the
 * server's guess come from the same name rules.
 */
class CategoryClassifierTest {

    record NameExample(String name, String category) {}

    record SourceExample(List<String> sources, String name, String category) {}

    record ExamplesFile(List<NameExample> names, List<SourceExample> sources) {}

    /** Maven runs the tests in backend/, so the frontend is one level up. */
    private static final ExamplesFile EXAMPLES = read();

    private static ExamplesFile read() {
        try {
            String json = Files.readString(Path.of("..", "frontend", "src", "shared", "categories.examples.json"));
            return JsonMapper.builder().build().readValue(json, ExamplesFile.class);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    static Stream<NameExample> names() {
        return EXAMPLES.names().stream();
    }

    static Stream<SourceExample> sources() {
        return EXAMPLES.sources().stream();
    }

    @ParameterizedTest
    @MethodSource("names")
    void nameKeywordsInAnyCaseAndLanguage(NameExample example) {
        assertThat(CategoryClassifier.classifyName(example.name()).key()).as(example.name())
            .isEqualTo(example.category());
    }

    @ParameterizedTest
    @MethodSource("sources")
    void sourceDataComesBeforeTheName(SourceExample example) {
        assertThat(CategoryClassifier.classify(example.sources(), example.name()).key())
            .as("%s / %s", example.sources(), example.name())
            .isEqualTo(example.category());
    }

    @Test
    void explicitSourceDataWinsOverTheName() {
        assertThat(CategoryClassifier.classify(List.of("Спідниці"), "Сукня Ліна")).isEqualTo(ProductCategory.SKIRTS);
        // A type that names no category falls through to the name.
        assertThat(CategoryClassifier.classify(List.of("Новинки"), "Сукня Ліна")).isEqualTo(ProductCategory.DRESSES);
        // Nulls and blanks are skipped.
        assertThat(CategoryClassifier.classify(Arrays.asList(null, " "), "Шорти")).isEqualTo(ProductCategory.SHORTS);
    }

    @Test
    void differentCasesOfOneWord() {
        for (String name : List.of("Сукня", "Сукні", "Сукню", "Сукнею", "Сукень", "суконь")) {
            assertThat(CategoryClassifier.classifyName(name)).as(name).isEqualTo(ProductCategory.DRESSES);
        }
        for (String name : List.of("Куртка", "Куртки", "Куртку", "куртці", "курткою")) {
            assertThat(CategoryClassifier.classifyName(name)).as(name).isEqualTo(ProductCategory.OUTERWEAR);
        }
    }

    @Test
    void unknownIsOther() {
        assertThat(CategoryClassifier.classifyName("Сумка шкіряна")).isEqualTo(ProductCategory.OTHER);
        assertThat(CategoryClassifier.classifyName(null)).isEqualTo(ProductCategory.OTHER);
        assertThat(CategoryClassifier.classify(List.of(), "")).isEqualTo(ProductCategory.OTHER);
        // A keyword inside another word does not count: «топ» in «стопа».
        assertThat(CategoryClassifier.classifyName("Стопа")).isEqualTo(ProductCategory.OTHER);
    }

    @Test
    void keyRegexListsEveryCategory() {
        assertThat(ProductCategory.KEY_REGEX).isEqualTo(String.join("|", ProductCategory.keys()));
        assertThat(ProductCategory.keys()).startsWith("tops").endsWith("other").hasSize(13);
    }
}
