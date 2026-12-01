package ua.fulla.common;

import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * An email that may be left out: null or blank means "no email" (the buyer profile, where an
 * account may have only a phone, ADR-0016); any other value has the {@link StrictEmail} rules.
 */
@Target({ElementType.FIELD, ElementType.RECORD_COMPONENT, ElementType.PARAMETER})
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = OptionalEmail.Validator.class)
public @interface OptionalEmail {

    String message() default "EMAIL_TAKEN_OR_INVALID: email must look like name@domain.tld";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    class Validator implements ConstraintValidator<OptionalEmail, String> {
        @Override
        public boolean isValid(String email, ConstraintValidatorContext context) {
            return UnicodeText.isBlank(email) || StrictEmailValidator.isValid(StrictEmailValidator.normalize(email));
        }
    }
}
