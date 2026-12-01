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
 * An optional birth year (ADR-0024, addendum 2026-12-01): null means "not given"; any other
 * value is from the current year (Kyiv time) minus {@link #MAX_AGE} to the current year minus
 * {@link #MIN_AGE}. The same rule as {@code isOptionalBirthYear} in
 * frontend/src/shared/validation.ts, checked with the same examples.
 */
@Target({ElementType.FIELD, ElementType.RECORD_COMPONENT, ElementType.PARAMETER})
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = BirthYear.Validator.class)
public @interface BirthYear {

    int MAX_AGE = 100;
    int MIN_AGE = 14;
    ZoneId ZONE = ZoneId.of("Europe/Kyiv");

    String message() default "VALIDATION_FAILED: birthYear must be from the current year minus 100 to the current year minus 14";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    class Validator implements ConstraintValidator<BirthYear, Integer> {
        @Override
        public boolean isValid(Integer year, ConstraintValidatorContext context) {
            return year == null || isValid(year, Clock.system(ZONE));
        }

        /** The rule for a given clock (tests pin the year). */
        public static boolean isValid(int year, Clock clock) {
            int current = Year.now(clock).getValue();
            return year >= current - MAX_AGE && year <= current - MIN_AGE;
        }
    }
}
