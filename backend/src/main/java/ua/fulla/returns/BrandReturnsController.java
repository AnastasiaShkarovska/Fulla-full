package ua.fulla.returns;

import java.util.List;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.CheckoutProperties;
import ua.fulla.common.SessionAccount;

/**
 * The brand's returns (ADR-0034): {@code /api/cabinet/returns/**}, ROLE_BRAND (SecurityConfig).
 * Only requests about the brand's own orders; another brand's request is 404.
 */
@RestController
class BrandReturnsController {

    private final ReturnService service;
    private final CheckoutProperties checkout;

    BrandReturnsController(ReturnService service, CheckoutProperties checkout) {
        this.service = service;
        this.checkout = checkout;
    }

    @GetMapping("/api/cabinet/returns")
    List<ReturnViews.Summary> list(@AuthenticationPrincipal SessionAccount brand,
            @RequestParam(required = false) String status) {
        checkout.requireEnabled();
        return service.brandList(brand.accountId(), status);
    }

    /** «Хто оплачує зворотну доставку»: BUYER, BRAND or BRAND_IF_DEFECT. */
    @GetMapping("/api/cabinet/returns/settings")
    ReturnViews.Settings settings(@AuthenticationPrincipal SessionAccount brand) {
        checkout.requireEnabled();
        return service.settings(brand.accountId());
    }

    @PutMapping("/api/cabinet/returns/settings")
    ReturnViews.Settings saveSettings(@AuthenticationPrincipal SessionAccount brand,
            @RequestBody(required = false) ReturnViews.SettingsRequest body) {
        checkout.requireEnabled();
        return service.saveSettings(brand.accountId(), body);
    }

    @GetMapping("/api/cabinet/returns/{id}")
    ReturnViews.Details details(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id) {
        checkout.requireEnabled();
        return service.brandDetails(brand.accountId(), id);
    }

    @PostMapping("/api/cabinet/returns/{id}/approve")
    ReturnViews.Details approve(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id) {
        checkout.requireEnabled();
        return service.approve(brand.accountId(), id);
    }

    @PostMapping("/api/cabinet/returns/{id}/reject")
    ReturnViews.Details reject(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id,
            @RequestBody(required = false) ReturnViews.ReasonRequest body) {
        checkout.requireEnabled();
        return service.reject(brand.accountId(), id, body == null ? null : body.reason());
    }

    /** «Річ отримано»: a card return is refunded through the brand's LiqPay right away. */
    @PostMapping("/api/cabinet/returns/{id}/receive")
    ReturnViews.Details receive(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id) {
        checkout.requireEnabled();
        return service.receive(brand.accountId(), id);
    }

    /** «Спробувати ще» after REFUND_FAILED. */
    @PostMapping("/api/cabinet/returns/{id}/retry-refund")
    ReturnViews.Details retryRefund(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id) {
        checkout.requireEnabled();
        return service.retryRefund(brand.accountId(), id);
    }

    /** «Кошти повернено»: a cash-on-delivery return paid back by the brand itself. */
    @PostMapping("/api/cabinet/returns/{id}/mark-refunded")
    ReturnViews.Details markRefunded(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id) {
        checkout.requireEnabled();
        return service.markRefunded(brand.accountId(), id);
    }

    @PostMapping("/api/cabinet/returns/{id}/ship-exchange")
    ReturnViews.Details shipExchange(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id,
            @RequestBody ReturnViews.TtnRequest body) {
        checkout.requireEnabled();
        return service.shipExchange(brand.accountId(), id, body.ttn());
    }

    @GetMapping("/api/cabinet/returns/{id}/photos/{imageId}")
    ResponseEntity<byte[]> photo(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id,
            @PathVariable UUID imageId) {
        checkout.requireEnabled();
        return ReturnPhotos.serve(service.photo(ReturnService.Side.BRAND, brand.accountId(), id, imageId));
    }
}
