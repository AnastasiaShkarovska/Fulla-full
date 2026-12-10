package ua.fulla.tryon;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** The English description for the model's prompt (garment_des), made offline (ADR-0030). */
class GarmentDescriptionTest {

    @Test
    void colourMaterialFitAndNoun() {
        assertThat(GarmentDescription.of("Футболка оверсайз", "Блакитний", "100% бавовна", "tops"))
            .isEqualTo("light blue cotton oversized t-shirt");
    }

    @Test
    void theNameIsUsedWhenThereIsNoColourOrMaterial() {
        assertThat(GarmentDescription.of("Сукня міді лляна чорна", null, null, "dresses"))
            .isEqualTo("black linen midi dress");
        assertThat(GarmentDescription.of("Спідниця плісе бежева", null, null, "skirts"))
            .isEqualTo("beige skirt");
    }

    @Test
    void anAdjectiveIsNeverTakenForTheNoun() {
        // «джинсова» is denim, not jeans; the noun is the jacket.
        assertThat(GarmentDescription.of("Джинсова куртка", null, null, "jackets")).isEqualTo("denim jacket");
        assertThat(GarmentDescription.of("Джинси прямі", "Синій", null, "trousers")).isEqualTo("blue jeans");
    }

    @Test
    void theCategoryGivesTheNounWhenTheNameHasNone() {
        assertThat(GarmentDescription.of("Модель «Ранок»", null, null, "knitwear")).isEqualTo("sweater");
        assertThat(GarmentDescription.of("Lileya 24", null, null, null)).isEqualTo("clothing");
    }

    @Test
    void synthetic_isNotBlue_andTheWordsAreAsciiAndShort() {
        String text = GarmentDescription.of("Худі синтетичне з довгою назвою, яка все одно залишиться коротким описом",
            null, null, "tops");
        assertThat(text).isEqualTo("hoodie");
        assertThat(text).matches("[a-z -]+").hasSizeLessThanOrEqualTo(GarmentDescription.MAX_LENGTH);
    }
}
