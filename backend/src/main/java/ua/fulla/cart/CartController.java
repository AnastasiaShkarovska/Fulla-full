package ua.fulla.cart;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.util.Map;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.cart.CartService.CartView;
import ua.fulla.common.SessionAccount;

/**
 * {@code /api/cart} (ADR-0029): public (a guest's cart lives in the {@code FULLA_CART} cookie);
 * every change needs the CSRF header like any other POST. 404 while checkout is off. Every
 * answer is the whole cart, so the header counter and the page stay in step.
 */
@RestController
class CartController {

    /**
     * «В кошик»: the size (variant) is required; the quantity is added to what is there. A card's
     * «Під мірки» line also takes {@code measurements} (cm by key) and {@code measurementComment}.
     */
    record AddItemRequest(
            @NotNull(message = "SIZE_REQUIRED: choose a size") UUID variantId,
            @NotNull(message = "QUANTITY_INVALID: quantity is required") Integer quantity,
            Map<String, BigDecimal> measurements,
            String measurementComment) {

        CartService.MeasurementsInput measured() {
            return measurements == null && measurementComment == null ? null
                : new CartService.MeasurementsInput(measurements, measurementComment);
        }
    }

    /** The quantity; for a line «під мірки» optionally new measurements («Змінити»). */
    record QuantityRequest(
            @NotNull(message = "QUANTITY_INVALID: quantity is required") Integer quantity,
            Map<String, BigDecimal> measurements,
            String measurementComment) {

        CartService.MeasurementsInput measured() {
            return measurements == null && measurementComment == null ? null
                : new CartService.MeasurementsInput(measurements, measurementComment);
        }
    }

    private final CartService service;
    CartController(CartService service) {
        this.service = service;
    }

    @GetMapping("/api/cart")
    CartView cart(@AuthenticationPrincipal SessionAccount account, HttpServletRequest request,
            HttpServletResponse response) {
        return service.view(account, request, response);
    }

    @PostMapping("/api/cart/items")
    CartView add(@AuthenticationPrincipal SessionAccount account, @Valid @RequestBody AddItemRequest body,
            HttpServletRequest request, HttpServletResponse response) {
        return service.add(account, request, response, body.variantId(), body.quantity(), body.measured());
    }

    @PatchMapping("/api/cart/items/{variantId}")
    CartView setQuantity(@AuthenticationPrincipal SessionAccount account, @PathVariable UUID variantId,
            @Valid @RequestBody QuantityRequest body, HttpServletRequest request, HttpServletResponse response) {
        return service.setQuantity(account, request, response, variantId, body.quantity(), body.measured());
    }

    @DeleteMapping("/api/cart/items/{variantId}")
    CartView remove(@AuthenticationPrincipal SessionAccount account, @PathVariable UUID variantId,
            HttpServletRequest request, HttpServletResponse response) {
        return service.remove(account, request, response, variantId);
    }
}
