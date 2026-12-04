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
    void theDescriptionCountsAndContradictionsAreUnisex() {
        assertThat(GenderClassifier.classify(List.of(), null, "Футболка базова", "Чоловіча футболка з бавовни", null))
            .isEqualTo(ProductGender.MEN);
        assertThat(GenderClassifier.classify(List.of(), null, "Футболка", "Подарунок для неї", null))
            .isEqualTo(ProductGender.WOMEN);
        // The site shows it in both sections, or its texts disagree: in neither section.
        assertThat(GenderClassifier.classify(List.of("Жінкам > Футболки", "Чоловікам > Футболки"), null, "Футболка",
            null, null)).isEqualTo(ProductGender.UNISEX);
        assertThat(GenderClassifier.classify(List.of("Women"), null, "Футболка", "Чоловічий крій", null))
            .isEqualTo(ProductGender.UNISEX);
        // A dress mentioned in passing in the description does not make it women's.
        assertThat(GenderClassifier.classify(List.of(), null, "Сорочка оверсайз", "Носіть із сукнею", null))
            .isEqualTo(ProductGender.UNISEX);
        assertThat(GenderClassifier.classify(List.of(), null, "Купальник роздільний", null, null))
            .isEqualTo(ProductGender.WOMEN);
    }

    @Test
    void aStoredCardIsRecomputedAgainstItsUrlNameAndDescription() {
        // Its texts agree, or say nothing: the stored gender (from the source's section) stays.
        assertThat(GenderClassifier.reclassify(ProductGender.WOMEN, null, "Футболка біла з принтом", null, null))
            .isEqualTo(ProductGender.WOMEN);
        assertThat(GenderClassifier.reclassify(ProductGender.MEN, "https://b.ua/cholovichi/1", "Футболка", null, null))
            .isEqualTo(ProductGender.MEN);
        // They contradict it: unisex, in neither section.
        assertThat(GenderClassifier.reclassify(ProductGender.WOMEN, null, "Футболка чоловіча", null, null))
            .isEqualTo(ProductGender.UNISEX);
        assertThat(GenderClassifier.reclassify(ProductGender.WOMEN, null, "Худі", "Модель унісекс", null))
            .isEqualTo(ProductGender.UNISEX);
        // A unisex card is decided anew.
        assertThat(GenderClassifier.reclassify(ProductGender.UNISEX, null, "Футболка", "Жіноча футболка", null))
            .isEqualTo(ProductGender.WOMEN);
        assertThat(GenderClassifier.reclassify(ProductGender.UNISEX, null, "Модель 5", null, ProductCategory.DRESSES))
            .isEqualTo(ProductGender.WOMEN);
        assertThat(GenderClassifier.reclassify(ProductGender.UNISEX, null, "Футболка-2208", null, null))
            .isEqualTo(ProductGender.UNISEX);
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
