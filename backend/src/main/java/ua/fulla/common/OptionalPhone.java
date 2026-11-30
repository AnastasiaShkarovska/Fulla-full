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
 * A phone that may be left out: null or blank means "no phone"; any other value must be a phone
 * as at registration ({@link LoginId#parse} gives kind PHONE: +380…, 0…, 380…, or + and 8–15
 * digits elsewhere). An email typed here is not a phone.
 */
@Target({ElementType.FIELD, ElementType.RECORD_COMPONENT, ElementType.PARAMETER})
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = OptionalPhone.Validator.class)
public @interface OptionalPhone {

    String message() default "LOGIN_INVALID: phone must be a phone number (+380…)";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    class Validator implements ConstraintValidator<OptionalPhone, String> {
        @Override
        public boolean isValid(String phone, ConstraintValidatorContext context) {
            if (UnicodeText.isBlank(phone)) {
                return true;
            }
            LoginId parsed = LoginId.parse(phone);
            return parsed != null && parsed.kind() == LoginId.Kind.PHONE;
        }
    }
}
