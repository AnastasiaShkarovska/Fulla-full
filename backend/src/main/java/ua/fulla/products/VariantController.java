package ua.fulla.products;

import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.SessionAccount;

/**
 * Sizes with stock (ADR-0029): {@code GET /api/products/{id}/variants} (public) and
 * {@code GET/PUT /api/brand/products/{id}/variants} (ROLE_BRAND). 404 while checkout is off.
 */
@RestController
class VariantController {

    /** {@code stock}: null = «під замовлення / уточнюється»; left out of the JSON then. */
    record VariantResponse(
            UUID id,
            String size,
            String color,
            @JsonInclude(JsonInclude.Include.NON_NULL) String sku,
            @JsonInclude(JsonInclude.Include.NON_NULL) Integer stock,
            boolean available) {

        static VariantResponse of(ProductVariant v) {
            return new VariantResponse(v.id(), v.size(), v.color(), v.sku(), v.stock(), v.available());
        }
    }

    /**
     * {@code paymentReady}: the brand takes some payment (ADR-0033); else «В кошик» stays disabled.
     * {@code tailoring}: «Під мої мірки» (the brand sews this card to the buyer's measurements);
     * left out while it is off.
     */
    record PublicVariantsResponse(UUID productId, boolean purchasable, List<VariantResponse> variants,
            boolean paymentReady,
            @JsonInclude(JsonInclude.Include.NON_NULL) VariantService.PublicTailoring tailoring) {}

    /** «Пошиття під мірки» in the cabinet (GET and PUT). */
    record TailoringRequest(
            @NotNull(message = "TAILORING_INVALID: enabled is required") Boolean enabled,
            @NotNull(message = "TAILORING_INVALID: surchargeUah is required") Integer surchargeUah,
            Integer leadTimeMinDays,
            Integer leadTimeMaxDays,
            List<String> requiredMeasurements) {}

    record VariantsRequest(
            @NotNull(message = "VARIANTS_INVALID: variants is required")
            List<VariantService.VariantInput> variants) {}

    record VariantsResponse(List<VariantResponse> variants) {}

    private final VariantService service;
    VariantController(VariantService service) {
        this.service = service;
    }

    @GetMapping("/api/products/{id}/variants")
    PublicVariantsResponse publicVariants(@PathVariable UUID id) {
        VariantService.PublicVariants result = service.publicVariants(id);
        return new PublicVariantsResponse(result.productId(), result.purchasable(),
            result.variants().stream().map(VariantResponse::of).toList(), result.paymentReady(),
            result.tailoring());
    }

    @GetMapping("/api/brand/products/{id}/tailoring")
    TailoringSettings tailoring(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id) {
        return service.brandTailoring(brand.accountId(), id);
    }

    @PutMapping("/api/brand/products/{id}/tailoring")
    TailoringSettings saveTailoring(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id,
            @Valid @RequestBody TailoringRequest body) {
        return service.saveTailoring(brand.accountId(), id, new TailoringSettings(body.enabled(),
            body.surchargeUah(), body.leadTimeMinDays(), body.leadTimeMaxDays(),
            body.requiredMeasurements() == null ? List.of() : body.requiredMeasurements()));
    }

    @GetMapping("/api/brand/products/{id}/variants")
    VariantsResponse brandVariants(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id) {
        return new VariantsResponse(
            service.brandVariants(brand.accountId(), id).stream().map(VariantResponse::of).toList());
    }

    @PutMapping("/api/brand/products/{id}/variants")
    VariantsResponse replace(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id,
            @Valid @RequestBody VariantsRequest body) {
        return new VariantsResponse(service.replaceByBrand(brand.accountId(), id, body.variants())
            .stream().map(VariantResponse::of).toList());
    }
}
