package ua.fulla.products;

import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;
import ua.fulla.common.HttpUrl;
import ua.fulla.common.HttpsUrl;
import ua.fulla.common.NewArrivals;
import ua.fulla.common.SessionAccount;

/** {@code /api/brand/products} (api.md §2.1); ROLE_BRAND is required by SecurityConfig. */
@RestController
class ProductController {

    private static final String PRICE_OR_PHOTO = "CARD_INVALID_PRICE_OR_PHOTO: ";
    private static final String URL = "CARD_INVALID_URL: ";

    /**
     * The card form (api.md §4.1), fields in form order. The brand comes from the session,
     * never from the body. {@code priceUah} is a BigDecimal so that 2400.5 is refused instead
     * of being cut to 2400; varchar(2048) limits the URLs.
     */
    @OnePhotoSource
    record CardRequest(
            @CardName String name,
            /** ADR-0019: a key of the fixed list; optional (POST: guessed from the name, PUT: kept). */
            @Pattern(regexp = ProductCategory.KEY_REGEX,
                     message = "VALIDATION_FAILED: category must be a key of the category list")
            String category,
            /** «Для кого»: WOMEN, MEN or UNISEX; optional (POST: guessed from the name, PUT: kept). */
            @Pattern(regexp = "WOMEN|MEN|UNISEX", message = "VALIDATION_FAILED: gender must be WOMEN, MEN or UNISEX")
            String gender,
            @NotNull(message = PRICE_OR_PHOTO + "priceUah is required")
            @Positive(message = PRICE_OR_PHOTO + "priceUah must be greater than 0")
            @Max(value = 1_000_000, message = PRICE_OR_PHOTO + "priceUah must be at most 1000000")
            @Digits(integer = 7, fraction = 0, message = PRICE_OR_PHOTO + "priceUah must be a whole number")
            BigDecimal priceUah,
            UUID photoImageId,
            @Size(max = 2048, message = PRICE_OR_PHOTO + "photoUrl must be at most 2048 characters")
            @HttpsUrl(message = PRICE_OR_PHOTO + "photoUrl must be an https:// URL")
            String photoUrl,
            @NotNull(message = URL + "productUrl is required")
            @Size(max = 2048, message = URL + "productUrl must be at most 2048 characters")
            @HttpUrl(message = URL + "productUrl must be an absolute http:// or https:// URL")
            String productUrl,
            /** «Стара ціна»: optional; a whole number above priceUah (checked in toDraft). */
            BigDecimal oldPriceUah,
            /** «Акція до»: optional {@code YYYY-MM-DD}, the sale's last day (Kyiv); needs oldPriceUah. */
            String saleEndsOn) {}

    /** Bulk publish (ADR-0017): 1…500 card IDs. */
    record BulkPublishRequest(
            @NotNull(message = "VALIDATION_FAILED: ids is required")
            @Size(min = 1, max = 500, message = "VALIDATION_FAILED: ids must have 1 to 500 items")
            List<@NotNull UUID> ids) {}

    record BulkPublishResponse(List<UUID> publishedIds, List<UUID> skippedIds) {}

    record BulkUnpublishResponse(List<UUID> unpublishedIds, List<UUID> skippedIds) {}

    /**
     * Brand card = PublicCard + {@code photoImageId, status, publishedAt, createdAt} (api.md §2.1, §2.2),
     * plus {@code sourceUrl} only for a card imported from the brand's site (ADR-0017).
     */
    record BrandCardResponse(
            UUID id,
            String name,
            String brandName,
            int priceUah,
            String photoUrl,
            String productUrl,
            ProductCategory category,
            ProductGender gender,
            UUID photoImageId,
            ProductStatus status,
            Instant publishedAt,
            /** ADR-0036: the first publication (never reset); left out for a card never published. */
            @JsonInclude(JsonInclude.Include.NON_NULL) Instant firstPublishedAt,
            /** «Новинка до ДД.ММ»: first published within the last 14 days (NewArrivals). */
            @com.fasterxml.jackson.annotation.JsonProperty("isNew") boolean isNew,
            /** Until when it is new; left out for a card never published. */
            @JsonInclude(JsonInclude.Include.NON_NULL) Instant newUntil,
            Instant createdAt,
            @JsonInclude(JsonInclude.Include.NON_NULL) String sourceUrl,
            @JsonInclude(JsonInclude.Include.NON_NULL) List<String> editedFields,
            /**
             * «Немає на сайті» since (ADR-0017); for a CSV card «Немає у файлі» since the upload
             * that left it out. Left out while the site (the file) lists the card.
             */
            @JsonInclude(JsonInclude.Include.NON_NULL) Instant notOnSiteSince,
            /** {@code SITE} or {@code CSV} for an imported card; left out for a hand-made one. */
            @JsonInclude(JsonInclude.Include.NON_NULL) String importSource,
            /** «Стара ціна» as the brand saved it (also after the sale's end); left out when none. */
            @JsonInclude(JsonInclude.Include.NON_NULL) Integer oldPriceUah,
            /** «Акція до» (the sale's last day, Kyiv); left out when none. */
            @JsonInclude(JsonInclude.Include.NON_NULL) java.time.LocalDate saleEndsOn) {

        /** DB names of {@code products.edited_fields} → the JSON field names of the card. */
        private static final Map<String, String> EDITED_FIELD_NAMES = Map.of(
            "name", "name", "price_uah", "priceUah", "photo", "photo", "product_url", "productUrl");

        static BrandCardResponse of(ProductCard card) {
            // photoUrl is what an <img> loads: the uploaded image or the brand's https:// URL.
            String photoUrl = card.photoImageId() != null ? "/api/images/" + card.photoImageId() : card.photoUrl();
            return new BrandCardResponse(
                card.id(),
                card.name(),
                card.brandName(),
                card.priceUah(),
                photoUrl,
                card.productUrl(),
                card.category(),
                card.gender(),
                card.photoImageId(),
                card.status(),
                card.publishedAt(),
                card.firstPublishedAt(),
                NewArrivals.isNew(card.firstPublishedAt(), Instant.now()),
                NewArrivals.newUntil(card.firstPublishedAt()),
                card.createdAt(),
                card.sourceUrl(),
                // Only an imported card has the list (ADR-0017); hand-made cards leave the key out.
                card.sourceUrl() == null ? null
                    : card.editedFields().stream().map(f -> EDITED_FIELD_NAMES.getOrDefault(f, f)).toList(),
                card.missingSince(),
                card.importKind() == null ? null : card.importKind().toUpperCase(java.util.Locale.ROOT),
                card.oldPriceUah(),
                card.saleEndsAt() == null ? null : Sale.lastDay(card.saleEndsAt()));
        }
    }

    private final ProductService service;

    ProductController(ProductService service) {
        this.service = service;
    }

    /** A plain JSON array, newest first. */
    @GetMapping("/api/brand/products")
    List<BrandCardResponse> list(@AuthenticationPrincipal SessionAccount brand) {
        return service.listOwn(brand.accountId()).stream().map(BrandCardResponse::of).toList();
    }

    @PostMapping("/api/brand/products")
    @ResponseStatus(HttpStatus.CREATED)
    BrandCardResponse create(@AuthenticationPrincipal SessionAccount brand, @Valid @RequestBody CardRequest request) {
        return BrandCardResponse.of(service.createDraft(brand.accountId(), toDraft(request)));
    }

    private static ProductDraft toDraft(CardRequest request) {
        return new ProductDraft(
            request.name(),
            request.priceUah().intValueExact(),
            request.photoImageId(),
            request.photoUrl(),
            request.productUrl(),
            request.category() == null ? null : ProductCategory.fromKey(request.category()).orElseThrow(),
            request.gender() == null ? null : ProductGender.fromKey(request.gender()).orElseThrow(),
            oldPrice(request),
            saleEnd(request));
    }

    /** «Стара ціна»: null, or a whole number above the price (≤ 1 000 000); else 400. */
    private static Integer oldPrice(CardRequest request) {
        BigDecimal old = request.oldPriceUah();
        if (old == null) {
            return null;
        }
        boolean whole = old.stripTrailingZeros().scale() <= 0;
        if (!whole || old.compareTo(BigDecimal.valueOf(1_000_000)) > 0 || old.compareTo(request.priceUah()) <= 0) {
            throw invalidSale("oldPriceUah", "oldPriceUah must be a whole number above priceUah");
        }
        return old.intValueExact();
    }

    /** «Акція до»: null, or a date with an old price; the sale lasts to the end of that day. */
    private static Instant saleEnd(CardRequest request) {
        if (request.saleEndsOn() == null || request.saleEndsOn().isBlank()) {
            return null;
        }
        java.time.LocalDate day = Sale.parseDay(request.saleEndsOn());
        if (day == null || request.oldPriceUah() == null) {
            throw invalidSale("saleEndsOn", "saleEndsOn must be YYYY-MM-DD and needs oldPriceUah");
        }
        return Sale.endOf(day);
    }

    private static ApiException invalidSale(String field, String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.CARD_INVALID_OLD_PRICE, message,
            Map.of(field, ErrorCode.CARD_INVALID_OLD_PRICE));
    }

    /** US-26 S1: edits a Draft; 409 CARD_NOT_EDITABLE for a Published card. */
    @PutMapping("/api/brand/products/{id}")
    BrandCardResponse update(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id,
            @Valid @RequestBody CardRequest request) {
        return BrandCardResponse.of(service.updateDraft(brand.accountId(), id, toDraft(request)));
    }

    /** ADR-0017: publishes many Drafts at once with the same consent gate as one card. */
    @PostMapping("/api/brand/products/publish")
    BulkPublishResponse publishMany(@AuthenticationPrincipal SessionAccount brand,
            @Valid @RequestBody BulkPublishRequest request) {
        var result = service.publishMany(brand.accountId(), request.ids());
        return new BulkPublishResponse(result.publishedIds(), result.skippedIds());
    }

    /** «Зняти вибрані з публікації» (US-31 CL): many Published cards back to Draft; the same 1…500 IDs. */
    @PostMapping("/api/brand/products/unpublish")
    BulkUnpublishResponse unpublishMany(@AuthenticationPrincipal SessionAccount brand,
            @Valid @RequestBody BulkPublishRequest request) {
        var result = service.unpublishMany(brand.accountId(), request.ids());
        return new BulkUnpublishResponse(result.unpublishedIds(), result.skippedIds());
    }

    /** US-31, api.md §4.2: no request body; 200 with the card, now {@code PUBLISHED}. */
    @PostMapping("/api/brand/products/{id}/publish")
    BrandCardResponse publish(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id) {
        return BrandCardResponse.of(service.publish(brand.accountId(), id));
    }

    /**
     * «Прибрати зі списку» (ADR-0017): hides a «Немає на сайті» card from the cabinet list; 204.
     * 409 INVALID_STATE for a card the site still lists.
     */
    @PostMapping("/api/brand/products/{id}/remove-from-list")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void removeFromList(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id) {
        service.removeFromList(brand.accountId(), id);
    }

    /** US-31 CL: no request body; 200 with the card, back to {@code DRAFT}. */
    @PostMapping("/api/brand/products/{id}/unpublish")
    BrandCardResponse unpublish(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id) {
        return BrandCardResponse.of(service.unpublish(brand.accountId(), id));
    }
}
