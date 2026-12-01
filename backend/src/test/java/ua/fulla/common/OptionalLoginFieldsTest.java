package ua.fulla.common;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.stream.Stream;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

/** @OptionalEmail and @OptionalPhone on the examples shared with Vitest (R-T17). */
class OptionalLoginFieldsTest {

    final OptionalEmail.Validator email = new OptionalEmail.Validator();
    final OptionalPhone.Validator phone = new OptionalPhone.Validator();

    static Stream<String> validEmails() {
        return ValidationExamples.optionalEmail(true);
    }

    static Stream<String> invalidEmails() {
        return ValidationExamples.optionalEmail(false);
    }

    static Stream<String> validPhones() {
        return ValidationExamples.optionalPhone(true);
    }

    static Stream<String> invalidPhones() {
        return ValidationExamples.optionalPhone(false);
    }

    @ParameterizedTest
    @MethodSource("validEmails")
    void acceptsEmail(String value) {
        assertThat(email.isValid(value, null)).isTrue();
    }

    @ParameterizedTest
    @MethodSource("invalidEmails")
    void refusesEmail(String value) {
        assertThat(email.isValid(value, null)).isFalse();
    }

    @ParameterizedTest
    @MethodSource("validPhones")
    void acceptsPhone(String value) {
        assertThat(phone.isValid(value, null)).isTrue();
        assertThat(phone.isValid(null, null)).isTrue();
    }

    @ParameterizedTest
    @MethodSource("invalidPhones")
    void refusesPhone(String value) {
        assertThat(phone.isValid(value, null)).isFalse();
    }
}
