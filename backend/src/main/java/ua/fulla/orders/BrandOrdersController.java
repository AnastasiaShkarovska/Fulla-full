package ua.fulla.orders;

import java.time.LocalDate;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.SessionAccount;

/**
 * «Замовлення» in the brand cabinet (ADR-0029): ROLE_BRAND (SecurityConfig, /api/brand/**).
 * The brand only ever sees its own brand orders; another brand's ID is unknown (404).
 */
@RestController
class BrandOrdersController {

    record CancelRequest(String reason) {}

    record ShipRequest(String ttn) {}

    private final OrderService service;

    BrandOrdersController(OrderService service) {
        this.service = service;
    }

    @GetMapping("/api/brand/orders")
    OrderViews.BrandOrderList list(@AuthenticationPrincipal SessionAccount brand) {
        return service.brandOrders(brand.accountId());
    }

    /** Sales in a period (Kyiv dates, inclusive): a report only, settlements stay outside FULLA. */
    @GetMapping("/api/brand/orders/report")
    OrderViews.SalesReport report(@AuthenticationPrincipal SessionAccount brand,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return service.report(brand.accountId(), from, to);
    }

    /** «Статистика» (ADR-0033): orders, payments, deliveries, clicks and likes per month. */
    @GetMapping("/api/brand/stats")
    OrderViews.BrandStats stats(@AuthenticationPrincipal SessionAccount brand) {
        return service.stats(brand.accountId());
    }

    @GetMapping("/api/brand/orders/{id}")
    OrderViews.BrandOrderDetails order(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id) {
        return service.brandOrder(brand.accountId(), id);
    }

    @PostMapping("/api/brand/orders/{id}/confirm")
    OrderViews.BrandOrderDetails confirm(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id) {
        return service.confirm(brand.accountId(), id);
    }

    @PostMapping("/api/brand/orders/{id}/cancel")
    OrderViews.BrandOrderDetails cancel(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id,
            @RequestBody CancelRequest body) {
        return service.cancel(brand.accountId(), id, body.reason());
    }

    @PostMapping("/api/brand/orders/{id}/ship")
    OrderViews.BrandOrderDetails ship(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id,
            @RequestBody ShipRequest body) {
        return service.ship(brand.accountId(), id, body.ttn());
    }

    @PostMapping("/api/brand/orders/{id}/deliver")
    OrderViews.BrandOrderDetails deliver(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id) {
        return service.deliver(brand.accountId(), id);
    }
}
