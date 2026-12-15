package ua.fulla.brandprofile;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.BrandName;
import ua.fulla.common.DisplayName;
import ua.fulla.common.HttpsUrl;
import ua.fulla.common.WebsiteUrl;
import ua.fulla.common.SessionAccount;

/** {@code /api/brand/profile} (api.md §2.1); ROLE_BRAND is required by SecurityConfig. */
@RestController
class BrandProfileController {

    /**
     * The documented request shape: {@code name} (US-22.1) and the one-way {@code consentGiven}
     * (US-22.2, INV-09). The logo is an uploaded image ({@code logoImageId}, the brand's own,
     * else 404); an external {@code logoUrl} is refused by {@link BrandProfileService#save}
     * ({@code 400 PROFILE_INVALID}, {@code fields.logo}).
     */
    record ProfileRequest(
            // «Контактна особа»: null keeps the stored value (BrandProfileService#save)
            @DisplayName(message = "VALIDATION_FAILED: contactName must be 1-50 characters without control characters")
            String contactName,
            @BrandName String name,
            @WebsiteUrl String websiteUrl,
            @Size(max = 2048, message = "PROFILE_INVALID: feedUrl must be at most 2048 characters")
            @HttpsUrl(message = "PROFILE_INVALID: feedUrl must be an https:// URL") String feedUrl,
            UUID logoImageId,
            @HttpsUrl(message = "PROFILE_INVALID: logoUrl must be an https:// URL") String logoUrl,
            Boolean consentGiven,
            /** Store cities (data-model.md §2.7): keys of the city directory; null keeps the stored ones. */
            List<String> storeCities,
            /**
             * The hero slide's (first) photo: https:// or /api/images/<id> of the brand's own upload;
             * null keeps the stored one, "" clears it (the service checks it, ADR-0032).
             */
            String heroPhotoUrl,
            /** ADR-0032: AUTO | WIDE | PAIR; null keeps the stored mode. */
            String heroMode,
            /** ADR-0032: the second photo of PAIR, like heroPhotoUrl. */
            String heroPhotoUrl2) {}

    record ProfileResponse(
            String contactName,
            String name,
            String websiteUrl,
            UUID logoImageId,
            String logoUrl,
            boolean consentGiven,
            String logoDisplayUrl,
            Instant consentGivenAt,
            String consentText,
            ProfileState state,
            String feedUrl,
            String siteDomain,
            Instant siteVerifiedAt,
            String verificationToken,
            /** Store cities in directory order; [] = online only. */
            List<String> storeCities,
            /** The (first) photo of the brand's slide in the hero carousel, or null. */
            String heroPhotoUrl,
            /** ADR-0032: how the slide looks, AUTO | WIDE | PAIR. */
            String heroMode,
            /** ADR-0032: the second photo of PAIR, or null. */
            String heroPhotoUrl2) {

        static ProfileResponse of(BrandProfile profile, List<String> storeCities) {
            String logoDisplayUrl = profile.logoImageId() != null
                ? "/api/images/" + profile.logoImageId()
                : profile.logoUrl();
            return new ProfileResponse(
                profile.contactName(),
                profile.name(),
                profile.websiteUrl(),
                profile.logoImageId(),
                profile.logoUrl(),
                profile.consentGivenAt() != null,
                logoDisplayUrl,
                profile.consentGivenAt(),
                profile.consentText(),
                profile.state(),
                profile.feedUrl(),
                // ADR-0017: verified only while the website is on the verified domain.
                profile.siteVerified() ? profile.siteDomain() : null,
                profile.siteVerified() ? profile.siteVerifiedAt() : null,
                profile.verificationToken(),
                storeCities,
                profile.heroPhotoUrl(),
                profile.heroMode(),
                profile.heroPhotoUrl2());
        }
    }

    private final BrandProfileService service;

    BrandProfileController(BrandProfileService service) {
        this.service = service;
    }

    @GetMapping("/api/brand/profile")
    ProfileResponse get(@AuthenticationPrincipal SessionAccount brand) {
        return ProfileResponse.of(service.get(brand.accountId()), service.storeCities(brand.accountId()));
    }

    @PutMapping("/api/brand/profile")
    ProfileResponse save(@AuthenticationPrincipal SessionAccount brand, @Valid @RequestBody ProfileRequest request) {
        BrandProfile saved = service.save(brand.accountId(), request.contactName(), request.name(),
            request.websiteUrl(), request.feedUrl(), request.logoImageId(), request.logoUrl(), request.consentGiven(),
            request.storeCities(), request.heroPhotoUrl(), request.heroMode(), request.heroPhotoUrl2());
        return ProfileResponse.of(saved, service.storeCities(brand.accountId()));
    }
}
