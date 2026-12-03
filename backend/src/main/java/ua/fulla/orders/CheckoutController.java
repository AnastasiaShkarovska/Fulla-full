package ua.fulla.orders;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.AttemptLimiter;
import ua.fulla.common.CheckoutProperties;
import ua.fulla.common.SessionAccount;
import ua.fulla.payments.PaymentRedirect;

/**
 * /checkout (ADR-0029): {@code POST /api/checkout/orders} places the order from the cart
 * (guest or buyer, limited per IP), {@code GET /api/checkout/orders/{number}} shows it to the
 * buyer or browser that placed it, {@code POST …/{number}/pay} starts the card payment again.
 */
@RestController
class CheckoutController {

    private final OrderService service;
    private final AttemptLimiter limiter;

    CheckoutController(OrderService service, CheckoutProperties checkout) {
        this.service = service;
        this.limiter = AttemptLimiter.perMinute(checkout.maxOrdersPerMinute(),
            "Too many orders from this address, try again in a minute");
    }

    @PostMapping("/api/checkout/orders")
    @ResponseStatus(HttpStatus.CREATED)
    OrderViews.Placed place(@AuthenticationPrincipal SessionAccount account, @RequestBody CheckoutForm form,
            HttpServletRequest request, HttpServletResponse response) {
        limiter.check(request);
        return service.place(account, request, response, form);
    }

    @GetMapping("/api/checkout/orders/{number}")
    OrderViews.OrderDetails order(@AuthenticationPrincipal SessionAccount account, @PathVariable String number,
            HttpServletRequest request) {
        return service.ownOrder(account, request, number);
    }

    @PostMapping("/api/checkout/orders/{number}/pay")
    PaymentRedirect pay(@AuthenticationPrincipal SessionAccount account, @PathVariable String number,
            HttpServletRequest request) {
        limiter.check(request);
        return service.retryPayment(account, request, number);
    }
}
