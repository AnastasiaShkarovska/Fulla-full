package ua.fulla.common;

import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.format.ResolverStyle;
import java.util.Optional;

/**
 * An optional date of birth (ADR-0027, replaces the birth year of ADR-0024): null or blank means
 * "not given"; any other value is a real calendar date written {@code YYYY-MM-DD} (31.02 is
 * refused), not before {@link #EARLIEST} and not after today (Kyiv time). The same rule as
 * {@code isOptionalBirthDate} in frontend/src/shared/validation.ts, checked with the same examples.
 */
@Target({ElementType.FIELD, ElementType.RECORD_COMPONENT, ElementType.PARAMETER})
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = BirthDate.Validator.class)
public @interface BirthDate {

    LocalDate EARLIEST = LocalDate.of(1900, 1, 1);
    ZoneId ZONE = ZoneId.of("Europe/Kyiv");

    String message() default "VALIDATION_FAILED: birthDate must be a real date YYYY-MM-DD from 1900-01-01 to today";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    class Validator implements ConstraintValidator<BirthDate, String> {

        /** {@code uuuu}: the proleptic year, so STRICT accepts it without an era. */
        private static final DateTimeFormatter FORMAT =
            DateTimeFormatter.ofPattern("uuuu-MM-dd").withResolverStyle(ResolverStyle.STRICT);

        @Override
        public boolean isValid(String value, ConstraintValidatorContext context) {
            return isValid(value, Clock.system(ZONE));
        }

        /** The rule for a given clock (tests pin "today"). */
        public static boolean isValid(String value, Clock clock) {
            if (UnicodeText.isBlank(value)) {
                return true;
            }
            return parse(value)
                .filter(date -> !date.isBefore(EARLIEST) && !date.isAfter(LocalDate.now(clock)))
                .isPresent();
        }

        /** The date of a {@code YYYY-MM-DD} text (spaces around it ignored), or empty. */
        public static Optional<LocalDate> parse(String value) {
            try {
                return Optional.of(LocalDate.parse(value.strip(), FORMAT));
            } catch (DateTimeParseException e) {
                return Optional.empty();
            }
        }
    }
}
