package ua.fulla.common;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

/** @BirthYear (ADR-0024) on the examples shared with the zod schema (R-T17). */
class BirthYearTest {

    @Test
    void sharedExamples() {
        ValidationExamples.BirthYearExamples examples = ValidationExamples.birthYear();
        Clock clock = Clock.fixed(LocalDate.of(examples.currentYear(), 6, 1).atStartOfDay().toInstant(ZoneOffset.UTC),
            BirthYear.ZONE);
        assertThat(examples.examples()).isNotEmpty();
        for (ValidationExamples.Example example : examples.examples()) {
            assertThat(accepts(example.value(), clock)).as(example.value()).isEqualTo(example.valid());
        }
    }

    @Test
    void nullMeansNotGiven() {
        assertThat(new BirthYear.Validator().isValid(null, null)).isTrue();
    }

    /**
     * What the API does with the form's text: blank → null (not given); not an integer → the JSON
     * can't be read as a number (400 VALIDATION_FAILED); else the rule.
     */
    private static boolean accepts(String value, Clock clock) {
        String text = value.strip();
        if (text.isEmpty()) {
            return true;
        }
        try {
            return BirthYear.Validator.isValid(Integer.parseInt(text), clock);
        } catch (NumberFormatException e) {
            return false;
        }
    }
}
