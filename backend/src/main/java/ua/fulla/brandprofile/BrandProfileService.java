package ua.fulla.brandprofile;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.postgresql.util.PSQLException;
import org.postgresql.util.ServerErrorMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ua.fulla.common.ApiException;
import ua.fulla.common.CityDirectory;
import ua.fulla.common.BrandNameValidator;
import ua.fulla.common.DisplayName;
import ua.fulla.common.ErrorCode;
import ua.fulla.common.HttpsUrlValidator;
import ua.fulla.common.NameMatch;
import ua.fulla.common.SiteDomain;
import ua.fulla.common.WebsiteUrlValidator;
import ua.fulla.images.ImageService;

@Service
public class BrandProfileService {

    /**
     * The consent checkbox label, exactly as shown in the cabinet (US-22.2 CL). Stored with the
     * consent (A-17), so the text is fixed by the server, never taken from the request.
     */
    static final String CONSENT_TEXT =
        "Я надаю згоду платформі FULLA на демонстрацію логотипа, фотографій та інформації про товари мого бренду";

    private static final Logger log = LoggerFactory.getLogger(BrandProfileService.class);

    /** Constraint of brand_profiles (data-model.md) → the request field that is to blame. */
    private static final Map<String, String> CONSTRAINT_FIELDS = Map.ofEntries(
        Map.entry("brand_profiles_contact_name_length", "contactName"),
        Map.entry("brand_profiles_name_length", "name"),
        Map.entry("brand_profiles_consent_needs_name", "name"),
        Map.entry("brand_profiles_website_url_https", "websiteUrl"),
        Map.entry("brand_profiles_feed_url_https", "feedUrl"),
        Map.entry("brand_profiles_logo_url_https", "logo"),
        Map.entry("brand_profiles_one_logo_source", "logo"),
        Map.entry("brand_profiles_logo_image_fk", "logo"),
        Map.entry("brand_profiles_consent_pair", "consentGiven"),
        Map.entry("brand_profiles_hero_photo_url_https", "heroPhotoUrl"),
        Map.entry("brand_profiles_hero_photo_url_source", "heroPhotoUrl"),
        Map.entry("brand_profiles_hero_photo_url_2_source", "heroPhotoUrl2"),
        Map.entry("brand_profiles_hero_mode_check", "heroMode"));
    /**
     * Any double-quoted identifier in a server message. PostgreSQL translates the text around the
     * names (lc_messages: «violates check constraint» / «порушує перевірне обмеження»), never the
     * names themselves, so the fallback looks for a known constraint name among them.
     */
    private static final Pattern QUOTED_NAME = Pattern.compile("\"([a-z0-9_]+)\"");
    private static final Pattern TOO_LONG = Pattern.compile("character varying\\((\\d+)\\)");

    private final BrandProfileRepository repository;
    private final ImageService images;

    BrandProfileService(BrandProfileRepository repository, ImageService images) {
        this.repository = repository;
        this.images = images;
    }

    /**
     * Called by brand registration inside its transaction (T-9): the profile starts with the name
     * and website entered at registration (US-21), and the contact person («Ваше імʼя»), already
     * checked by Bean Validation (@DisplayName, @BrandName, @WebsiteUrl). With a name the state is
     * ACTIVE (domain-model.md §4.1).
     */
    @Transactional
    public BrandProfile create(UUID brandId, String rawContactName, String rawName, String websiteUrl) {
        writing(() -> {
            repository.insert(brandId, DisplayName.Validator.normalize(rawContactName),
                BrandNameValidator.normalize(rawName), WebsiteUrlValidator.normalize(websiteUrl));
            return null;
        });
        return get(brandId);
    }

    /**
     * Dev demo seed only (ADR-0022): whether any brand already has this name, compared like the
     * login does ({@link NameMatch}: case, spaces, Unicode forms don't matter).
     */
    public boolean nameInUse(String rawName) {
        return repository.allNames().stream().anyMatch(saved -> NameMatch.same(saved, rawName));
    }

    public BrandProfile get(UUID brandId) {
        return repository.findByBrandId(brandId).orElseThrow(() -> missingProfile(brandId));
    }

    /**
     * Saves the brand name (US-22.1 CL) and records the consent (US-22.2); the name format and the
     * logo URL are already checked by Bean Validation on the request record.
     *
     * <p>Consent is one-way for the brand (INV-09, T-5): {@code consentGiven=true} records the time
     * and {@link #CONSENT_TEXT} once, in the same {@code UPDATE} as the name, and never moves them;
     * {@code consentGiven=false} after consent was given is refused with {@code 409 CONSENT_LOCKED}
     * and nothing is saved. Only the operator ({@code ops}) withdraws consent (T-6).
     *
     * <p>The logo (US-22.1, «Логотип»): an image the brand uploaded ({@code POST /api/images}),
     * replaced like the name — {@code null} clears it. An image the brand did not upload, or an
     * unknown one, → {@code 404 NOT_FOUND} (T-8, api.md). An external {@code logoUrl} is still
     * refused ({@code 400 PROFILE_INVALID}, {@code fields.logo}): the profile only uploads. The
     * brand's own logo comes before the one the import finds on its site (BrandListService).
     *
     * <p>The contact person ({@code contactName}, «Контактна особа»): {@code null} keeps the stored
     * value, so callers that do not edit it (consent, feed) and old clients never clear it; a
     * given value has the @DisplayName rules (checked on the request record), and a blank one
     * is refused with {@code 400 VALIDATION_FAILED}, {@code fields.contactName}.
     */
    @Transactional
    public BrandProfile save(UUID brandId, String rawContactName, String rawName, String websiteUrl, String feedUrl,
            UUID logoImageId, String logoUrl, Boolean consentGiven, List<String> storeCities) {
        return save(brandId, rawContactName, rawName, websiteUrl, feedUrl, logoImageId, logoUrl, consentGiven,
            storeCities, null);
    }

    /** At most this long, like the other URLs of the profile. */
    static final int HERO_PHOTO_URL_MAX = 2048;

    /** {@link #save} with the first photo of the brand's hero slide only (the mode and the second photo kept). */
    public BrandProfile save(UUID brandId, String rawContactName, String rawName, String websiteUrl, String feedUrl,
            UUID logoImageId, String logoUrl, Boolean consentGiven, List<String> storeCities,
            String heroPhotoUrl) {
        return save(brandId, rawContactName, rawName, websiteUrl, feedUrl, logoImageId, logoUrl, consentGiven,
            storeCities, heroPhotoUrl, null, null);
    }

    /** An image the brand uploaded, as the hero photos reference it (lower-case UUID). */
    private static final Pattern UPLOADED_IMAGE = Pattern.compile(
        "/api/images/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})");

    /**
     * {@link #save} with the brand's hero slide (ADR-0032 «Банер бренду: три режими»):
     * <ul>
     *   <li>{@code heroMode}: {@code AUTO | WIDE | PAIR}; {@code null} keeps the stored one; any other
     *       value → {@code 400 PROFILE_INVALID}, {@code fields.heroMode};</li>
     *   <li>{@code heroPhotoUrl} / {@code heroPhotoUrl2}: {@code null} keeps the stored photo (the
     *       consent and feed saves don't send it), {@code ""} clears it; else an {@code https://} URL
     *       or {@code /api/images/<uuid>} of an image THIS brand uploaded (T-8), at most 2048
     *       characters; anything else → {@code 400 PROFILE_INVALID} on that field. Stored as it is,
     *       never fetched by the server (ADR-0007);</li>
     *   <li>the mode needs its photos, after the save: WIDE the first, PAIR both (else
     *       {@code 400 PROFILE_INVALID} on the missing ones). AUTO needs none and clears none, so
     *       the brand can go back to its own mode.</li>
     * </ul>
     * Nothing is saved when any check fails.
     */
    public BrandProfile save(UUID brandId, String rawContactName, String rawName, String websiteUrl, String feedUrl,
            UUID logoImageId, String logoUrl, Boolean consentGiven, List<String> storeCities,
            String heroPhotoUrl, String heroMode, String heroPhotoUrl2) {
        HeroMode mode = HeroMode.parse(heroMode);
        if (heroMode != null && mode == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.PROFILE_INVALID,
                "heroMode must be AUTO, WIDE or PAIR", Map.of("heroMode", ErrorCode.PROFILE_INVALID));
        }
        String heroPhoto = heroPhoto(brandId, heroPhotoUrl, "heroPhotoUrl");
        String heroPhoto2 = heroPhoto(brandId, heroPhotoUrl2, "heroPhotoUrl2");
        if (mode != null || heroPhoto != null || heroPhoto2 != null) {
            checkHeroModeHasPhotos(get(brandId), mode, heroPhoto, heroPhoto2);
        }
        // Checked first, so a wrong city saves nothing (data-model.md §2.7).
        List<String> cities = storeCities == null ? null : checkStoreCities(storeCities);
        String contactName = DisplayName.Validator.normalize(rawContactName);
        if (rawContactName != null && contactName == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED,
                "contactName must be 1-50 characters; send null to keep it",
                Map.of("contactName", ErrorCode.VALIDATION_FAILED));
        }
        // A rule across two fields: a logo is an uploaded image or an external URL, never both.
        if (logoImageId != null && logoUrl != null) {
            // Map.of has no order; the two fields carry the same code anyway.
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.PROFILE_INVALID,
                "give either logoImageId or logoUrl, not both",
                Map.of("logoImageId", ErrorCode.PROFILE_INVALID, "logoUrl", ErrorCode.PROFILE_INVALID));
        }
        if (logoUrl != null && !logoUrl.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.PROFILE_INVALID,
                "an external logo URL is not supported; upload the logo and send logoImageId",
                Map.of("logo", ErrorCode.PROFILE_INVALID));
        }
        if (logoImageId != null && !images.isOwnedBy(logoImageId, brandId)) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "No such image of this brand");
        }
        if (Boolean.FALSE.equals(consentGiven) && get(brandId).consentGivenAt() != null) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.CONSENT_LOCKED,
                "consent was already given and cannot be withdrawn by the brand");
        }
        String name = BrandNameValidator.normalize(rawName);
        boolean giveConsent = Boolean.TRUE.equals(consentGiven);
        String website = WebsiteUrlValidator.normalize(websiteUrl);
        String feed = feedUrl == null || feedUrl.isBlank() ? null : feedUrl.strip();
        // ADR-0017: the feed is on the website's domain; on another host (a Prom export, a
        // platform's CDN) only once the site is verified and stays on the verified domain
        // (addendum 2026-12-02 (4)). The address checks happen when it is read.
        if (feed != null && !feedAllowed(feed, website, get(brandId))) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.PROFILE_INVALID,
                "feedUrl must be on the domain of websiteUrl; another host only after the site is verified",
                Map.of("feedUrl", ErrorCode.PROFILE_INVALID));
        }
        // The website and the feed are replaced like the name; null clears them (optional in the
        // profile). A website on another domain clears the site verification (ADR-0017).
        BrandProfile saved = writing(() -> repository.updateProfile(brandId, contactName, name, website, feed,
                logoImageId, giveConsent, CONSENT_TEXT,
                mode == null ? null : mode.name(),
                heroPhoto != null, heroPhoto == null || heroPhoto.isEmpty() ? null : heroPhoto,
                heroPhoto2 != null, heroPhoto2 == null || heroPhoto2.isEmpty() ? null : heroPhoto2))
            .orElseThrow(() -> missingProfile(brandId));
        // null keeps the stored cities (the consent and feed saves don't send them); [] = online only.
        if (cities != null) {
            repository.replaceStoreCities(brandId, cities);
        }
        return saved;
    }

    /**
     * A hero photo of the request: null (keep) and "" (clear) as they are; else the checked
     * address — {@code https://} as sent (stripped), an uploaded image as
     * {@code /api/images/<lower-case uuid>}, only when this brand uploaded it.
     */
    private String heroPhoto(UUID brandId, String raw, String field) {
        if (raw == null) {
            return null;
        }
        String url = raw.strip();
        if (url.isEmpty()) {
            return "";
        }
        Matcher uploaded = UPLOADED_IMAGE.matcher(url);
        if (uploaded.matches()) {
            UUID imageId = UUID.fromString(uploaded.group(1));
            if (!images.isOwnedBy(imageId, brandId)) {
                throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.PROFILE_INVALID,
                    field + " must be an image this brand uploaded", Map.of(field, ErrorCode.PROFILE_INVALID));
            }
            return "/api/images/" + imageId;
        }
        if (url.length() > HERO_PHOTO_URL_MAX || !new HttpsUrlValidator().isValid(url, null)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.PROFILE_INVALID,
                field + " must be an https:// URL of at most " + HERO_PHOTO_URL_MAX
                    + " characters or /api/images/<id> of the brand's own upload",
                Map.of(field, ErrorCode.PROFILE_INVALID));
        }
        return url;
    }

    /** WIDE needs the first photo, PAIR both — as they will be after the save (ADR-0032). */
    static void checkHeroModeHasPhotos(BrandProfile stored, HeroMode sentMode, String sentPhoto, String sentPhoto2) {
        HeroMode mode = sentMode != null ? sentMode
            : java.util.Objects.requireNonNullElse(HeroMode.parse(stored.heroMode()), HeroMode.AUTO);
        boolean hasFirst = sentPhoto == null ? stored.heroPhotoUrl() != null : !sentPhoto.isEmpty();
        boolean hasSecond = sentPhoto2 == null ? stored.heroPhotoUrl2() != null : !sentPhoto2.isEmpty();
        Map<String, ErrorCode> missing = new java.util.LinkedHashMap<>();
        if ((mode == HeroMode.WIDE || mode == HeroMode.PAIR) && !hasFirst) {
            missing.put("heroPhotoUrl", ErrorCode.PROFILE_INVALID);
        }
        if (mode == HeroMode.PAIR && !hasSecond) {
            missing.put("heroPhotoUrl2", ErrorCode.PROFILE_INVALID);
        }
        if (!missing.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.PROFILE_INVALID,
                mode + " needs " + String.join(" and ", missing.keySet()), missing);
        }
    }

    /** At most this many store cities per brand. */
    static final int STORE_CITIES_MAX = 30;

    /**
     * The brand's store cities in directory order (data-model.md §2.7); empty = online only.
     */
    public List<String> storeCities(UUID brandId) {
        return CityDirectory.sorted(repository.storeCities(brandId));
    }

    /** Keys of the city directory, repeats dropped, ≤ 30; anything else → 400 VALIDATION_FAILED. */
    static List<String> checkStoreCities(List<String> keys) {
        List<String> unique = keys.stream().distinct().toList();
        if (unique.size() > STORE_CITIES_MAX || !unique.stream().allMatch(CityDirectory::isCity)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED,
                "storeCities must be at most " + STORE_CITIES_MAX + " keys of the city directory",
                Map.of("storeCities", ErrorCode.VALIDATION_FAILED));
        }
        return CityDirectory.sorted(unique);
    }

    /**
     * ADR-0017: stores a successful ownership check of {@code websiteUrl} (the value that was
     * checked). Empty when the brand changed its website while the check was running.
     */
    @Transactional
    public Optional<BrandProfile> markSiteVerified(UUID brandId, String websiteUrl) {
        return repository.markSiteVerified(brandId, websiteUrl, SiteDomain.of(websiteUrl));
    }

    /**
     * The feed's host is the website's domain (or a subdomain), or any host when the stored
     * profile has a verified site on the domain of the website being saved.
     */
    static boolean feedAllowed(String feed, String website, BrandProfile stored) {
        String host = hostOf(feed);
        if (website == null || host == null) {
            return false;
        }
        String domain = SiteDomain.of(website);
        if (SiteDomain.covers(domain, host)) {
            return true;
        }
        return stored.siteVerifiedAt() != null && stored.siteDomain() != null && stored.siteDomain().equals(domain);
    }

    private static String hostOf(String url) {
        try {
            return new URI(url).getHost();
        } catch (URISyntaxException e) {
            return null;
        }
    }

    /**
     * Runs a write of the profile row. Bean Validation checks the same rules first, so a database
     * constraint should never fail; if one does (a rule that drifted, data from an old version),
     * the brand gets {@code 400 PROFILE_INVALID} on the field it belongs to instead of a 500, and
     * the log keeps the full stack trace. A duplicate key is not the brand's input: rethrown.
     */
    private <T> T writing(Supplier<T> write) {
        try {
            return write.get();
        } catch (DuplicateKeyException e) {
            throw e;
        } catch (DataIntegrityViolationException e) {
            String field = blamedField(e);
            log.warn("brand_profiles constraint failed, answered 400 on field {}", field, e);
            if (field == null) {
                throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.PROFILE_INVALID,
                    "the profile breaks a database rule");
            }
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.PROFILE_INVALID,
                "the profile breaks a database rule on " + field, Map.of(field, ErrorCode.PROFILE_INVALID));
        }
    }

    /**
     * The field behind a constraint name or a «value too long» error; null when unknown.
     *
     * <p>Independent of the server language: the constraint name is read from the structured
     * field of the PostgreSQL error ({@link ServerErrorMessage#getConstraint()}), and only when the
     * driver gives none, from the quoted names in the message. The «too long» case is matched by
     * the type name {@code character varying(n)}, which PostgreSQL never translates either.
     */
    static String blamedField(DataIntegrityViolationException e) {
        for (Throwable cause = e; cause != null; cause = cause.getCause()) {
            if (cause instanceof PSQLException psql && psql.getServerErrorMessage() != null) {
                String constraint = psql.getServerErrorMessage().getConstraint();
                if (constraint != null) {
                    return CONSTRAINT_FIELDS.get(constraint);
                }
            }
        }
        String message = String.valueOf(e.getMostSpecificCause().getMessage());
        Matcher quoted = QUOTED_NAME.matcher(message);
        while (quoted.find()) {
            String field = CONSTRAINT_FIELDS.get(quoted.group(1));
            if (field != null) {
                return field;
            }
        }
        Matcher tooLong = TOO_LONG.matcher(message);
        if (tooLong.find()) {
            // name is varchar(50); website_url and logo_url are varchar(2048), and the logo URL
            // is refused before any write while the logo is not stored.
            return tooLong.group(1).equals("50") ? "name" : "websiteUrl";
        }
        return null;
    }

    // Registration always creates the profile row (T-9), so this is a broken-data case, not a 404.
    private static IllegalStateException missingProfile(UUID brandId) {
        return new IllegalStateException("Brand account " + brandId + " has no profile row");
    }
}
