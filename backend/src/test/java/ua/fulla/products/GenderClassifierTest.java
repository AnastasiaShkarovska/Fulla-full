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
 * GenderClassifier on the examples shared with the frontend (frontend/src/shared/
 * genders.examples.json): the cabinet form preselects «Для кого» with the same name rules.
 */
class GenderClassifierTest {

    record NameExample(String name, String gender) {}

    record SourceExample(List<String> sources, String url, String name, String gender) {}

    record ExamplesFile(List<NameExample> names, List<SourceExample> sources) {}

    private static final ExamplesFile EXAMPLES = read();

    private static ExamplesFile read() {
        try {
            String json = Files.readString(Path.of("..", "frontend", "src", "shared", "genders.examples.json"));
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
    void theNameGivesTheGender(NameExample example) {
        assertThat(GenderClassifier.classifyName(example.name()).name()).as(example.name())
            .isEqualTo(example.gender());
    }

    @ParameterizedTest
    @MethodSource("sources")
    void sourceCategoryThenUrlThenName(SourceExample example) {
        assertThat(GenderClassifier.classify(example.sources(), example.url(), example.name()).name())
            .as("%s / %s / %s", example.sources(), example.url(), example.name())
            .isEqualTo(example.gender());
    }

    @Test
    void womenIsNotReadAsMenAndFemaleNotAsMale() {
        assertThat(GenderClassifier.said("Women")).contains(ProductGender.WOMEN);
        assertThat(GenderClassifier.said("woman")).contains(ProductGender.WOMEN);
        assertThat(GenderClassifier.said("Female")).contains(ProductGender.WOMEN);
        assertThat(GenderClassifier.said("Menswear")).isEmpty();
        assertThat(GenderClassifier.said("mens")).contains(ProductGender.MEN);
        assertThat(GenderClassifier.said("/dlya_zhinok/")).contains(ProductGender.WOMEN);
    }

    @Test
    void dressesAndSkirtsAreWomensUnlessTheTextsSayOtherwise() {
        assertThat(GenderClassifier.classify(List.of("Сукні"), null, "Модель Ліна", ProductCategory.DRESSES))
            .isEqualTo(ProductGender.WOMEN);
        assertThat(GenderClassifier.classify(List.of(), null, "Модель 7", ProductCategory.SKIRTS))
            .isEqualTo(ProductGender.WOMEN);
        assertThat(GenderClassifier.classify(List.of("Чоловікам"), null, "Модель 7", ProductCategory.SKIRTS))
            .isEqualTo(ProductGender.MEN);
        assertThat(GenderClassifier.classify(List.of(), null, "Модель 7", ProductCategory.SHIRTS))
            .isEqualTo(ProductGender.UNISEX);
        assertThat(GenderClassifier.classify(List.of(), null, "Модель 7", null)).isEqualTo(ProductGender.UNISEX);
    }

    @Test
    void nullsBlanksAndBrokenUrlsAreUnisex() {
        assertThat(GenderClassifier.classify(Arrays.asList(null, " "), "not a url ::", null))
            .isEqualTo(ProductGender.UNISEX);
        assertThat(GenderClassifier.classify(null, null, "Худі")).isEqualTo(ProductGender.UNISEX);
    }

    @Test
    void anImportedItemGetsItsGenderFromTheSameRules() {
        assertThat(GenderClassifier.classify(List.of("Жіночий одяг"), "https://b.ua/p/1", "Штани"))
            .isEqualTo(ProductGender.WOMEN);
        assertThat(ProductGender.fromKey("men")).contains(ProductGender.MEN);
        assertThat(ProductGender.fromKey("MEN")).contains(ProductGender.MEN);
        assertThat(ProductGender.fromKey("kids")).isEmpty();
        assertThat(ProductGender.WOMEN.key()).isEqualTo("women");
    }
}
