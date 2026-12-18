package ua.fulla.questions;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** How a buyer is named in the public Q&A and to the brand (ADR-0035): never the full name. */
class QuestionNamesTest {

    @Test
    void firstNameAndTheInitialOfTheLastName() {
        assertThat(QuestionNames.shortName("Олена Коваль")).isEqualTo("Олена К.");
        assertThat(QuestionNames.shortName("  Олена   коваль-Шевченко ")).isEqualTo("Олена К.");
        assertThat(QuestionNames.shortName("Олена")).isEqualTo("Олена");
        assertThat(QuestionNames.shortName("Олена 123")).isEqualTo("Олена");
    }

    @Test
    void noNameIsNullTheFrontendSaysПокупець() {
        assertThat(QuestionNames.shortName(null)).isNull();
        assertThat(QuestionNames.shortName("   ")).isNull();
    }
}
