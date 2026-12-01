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
import java.time.Year;
import java.time.ZoneId;

/**
 * An optional birth year (ADR-0024): null means "not given"; any other value is from
 * {@link #MIN} to the current year (Kyiv time) minus {@link #MIN_AGE}. The same rule as
 * {@code birthYearSchema} in frontend/src/shared/validation.ts, checked with the same examples.
 */
@Target({ElementType.FIELD, ElementType.RECORD_COMPONENT, ElementType.PARAMETER})
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = BirthYear.Validator.class)
public @interface BirthYear {

    int MIN = 1920;
    int MIN_AGE = 13;
    ZoneId ZONE = ZoneId.of("Europe/Kyiv");

    String message() default "VALIDATION_FAILED: birthYear must be from 1920 to the current year minus 13";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    class Validator implements ConstraintValidator<BirthYear, Integer> {
        @Override
        public boolean isValid(Integer year, ConstraintValidatorContext context) {
            return year == null || isValid(year, Clock.system(ZONE));
        }

        /** The rule for a given clock (tests pin the year). */
        public static boolean isValid(int year, Clock clock) {
            return year >= MIN && year <= Year.now(clock).getValue() - MIN_AGE;
        }
    }
}
