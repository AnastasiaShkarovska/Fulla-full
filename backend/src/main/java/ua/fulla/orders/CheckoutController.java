package ua.fulla.orders;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.UUID;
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
 * buyer or browser that placed it, {@code POST …/{number}/pay} starts the card payment of one
 * brand's part (ADR-0033).
 */
@RestController
class CheckoutController {

    private final OrderService service;
    private final AttemptLimiter limiter;
    /** Guessing promo codes: 20 checks per address and minute. */
    private final AttemptLimiter promoLimiter = AttemptLimiter.perMinute(20,
        "Too many promo code checks from this address, try again in a minute");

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

    /** {@code POST /api/checkout/quote} body: the code (optional) and «Списати бонуси». */
    record QuoteRequest(String promoCode, Boolean useBonuses) {}

    /** {@code POST /api/checkout/promo} body: the code to check. */
    record PromoRequest(String code, Boolean useBonuses) {}

    /**
     * What the cart costs now: the lines, each discount in order, the total (orders.Discounts) and
     * the payment methods every brand of the cart accepts (ADR-0033).
     */
    @PostMapping("/api/checkout/quote")
    OrderViews.QuoteView quote(@AuthenticationPrincipal SessionAccount account, @RequestBody QuoteRequest body,
            HttpServletRequest request, HttpServletResponse response) {
        return service.quote(account, request, response, body.promoCode(), Boolean.TRUE.equals(body.useBonuses()));
    }

    /** «Застосувати»: checks the code (404 PROMO_NOT_FOUND, 409 PROMO_*) and gives the quote with it. */
    @PostMapping("/api/checkout/promo")
    OrderViews.QuoteView promo(@AuthenticationPrincipal SessionAccount account, @RequestBody PromoRequest body,
            HttpServletRequest request, HttpServletResponse response) {
        promoLimiter.check(request);
        String code = CheckoutForm.normalizePromo(body.code());
        if (code == null) {
            throw new ua.fulla.common.ApiException(HttpStatus.NOT_FOUND, ua.fulla.common.ErrorCode.PROMO_NOT_FOUND,
                "code is required", java.util.Map.of("promoCode", ua.fulla.common.ErrorCode.PROMO_NOT_FOUND));
        }
        return service.quote(account, request, response, code, Boolean.TRUE.equals(body.useBonuses()));
    }

    @GetMapping("/api/checkout/orders/{number}")
    OrderViews.OrderDetails order(@AuthenticationPrincipal SessionAccount account, @PathVariable String number,
            HttpServletRequest request) {
        return service.ownOrder(account, request, number);
    }

    /** {@code POST …/{number}/pay} body (optional): which brand's part to pay; none = the next unpaid one. */
    record PayRequest(UUID brandOrderId) {}

    /** «Оплатити» one brand's part (ADR-0033): «Оплата 1 з 2», a retry, or paying later. */
    @PostMapping("/api/checkout/orders/{number}/pay")
    PaymentRedirect pay(@AuthenticationPrincipal SessionAccount account, @PathVariable String number,
            @RequestBody(required = false) PayRequest body, HttpServletRequest request) {
        limiter.check(request);
        return service.pay(account, request, number, body == null ? null : body.brandOrderId());
    }
}
