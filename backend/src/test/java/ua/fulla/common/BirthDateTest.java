package ua.fulla.common;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

/** @BirthDate (ADR-0027) on the examples shared with the zod schema (R-T17). */
class BirthDateTest {

    @Test
    void sharedExamples() {
        ValidationExamples.BirthDateExamples examples = ValidationExamples.birthDate();
        // Noon in Kyiv of the pinned day: "today" is that date whatever the machine's zone.
        Clock clock = Clock.fixed(LocalDate.parse(examples.today()).atTime(12, 0).atZone(BirthDate.ZONE).toInstant(),
            BirthDate.ZONE);
        assertThat(examples.examples()).isNotEmpty();
        for (ValidationExamples.Example example : examples.examples()) {
            assertThat(BirthDate.Validator.isValid(example.value(), clock)).as(example.value())
                .isEqualTo(example.valid());
        }
    }

    @Test
    void nullMeansNotGiven() {
        assertThat(new BirthDate.Validator().isValid(null, (jakarta.validation.ConstraintValidatorContext) null)).isTrue();
    }

    @Test
    void parseIsStrict() {
        assertThat(BirthDate.Validator.parse(" 2000-02-29 ")).contains(LocalDate.of(2000, 2, 29));
        assertThat(BirthDate.Validator.parse("2001-02-29")).isEmpty();
        assertThat(BirthDate.Validator.parse("2001-2-3")).isEmpty();
    }
}
