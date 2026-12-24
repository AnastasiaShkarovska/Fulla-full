package ua.fulla.advertising;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import ua.fulla.common.BrandName;
import ua.fulla.common.DisplayName;
import ua.fulla.common.OptionalPhone;
import ua.fulla.common.StrictEmail;
import ua.fulla.common.StrictEmailValidator;

/** Request and response records of «Реклама на FULLA». */
final class AdvertiseViews {

    private AdvertiseViews() {}

    static final int MESSAGE_MAX = 1000;
    /** Something besides spaces; no control characters except line breaks and tabs. */
    private static final String PLAIN_TEXT = "(?s)(?=.*[^\\s\\p{Z}])[\\P{Cc}\\r\\n\\t]*";

    /** The form's fields in its order; every wrong one is {@code VALIDATION_FAILED}. */
    record AdvertiseRequestBody(
            @BrandName(message = "VALIDATION_FAILED: brandName must be 2-50 characters") String brandName,
            @DisplayName(required = true) String contactName,
            @StrictEmail(message = "VALIDATION_FAILED: email must look like name@domain.tld") String email,
            @OptionalPhone(message = "VALIDATION_FAILED: phone must be a phone number (+380…)") String phone,
            @NotNull @Size(min = 1, max = 5) List<@NotNull AdFormat> formats,
            @NotNull @Size(max = MESSAGE_MAX) @Pattern(regexp = PLAIN_TEXT) String message,
            @AssertTrue(message = "VALIDATION_FAILED: the privacy policy must be accepted") boolean privacyAccepted) {

        AdvertiseRequestBody {
            email = email == null ? null : StrictEmailValidator.normalize(email);
        }
    }

    /** One request in the administrator's «Заявки на рекламу». */
    record AdvertiseRequestView(
            UUID id,
            String brandName,
            String contactName,
            String email,
            String phone,
            List<AdFormat> formats,
            String message,
            Instant createdAt) {}
}
