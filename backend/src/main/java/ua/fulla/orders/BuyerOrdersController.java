package ua.fulla.orders;

import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.SessionAccount;

/** «Мої замовлення» (ADR-0029): ROLE_BUYER (SecurityConfig, /api/me/**); the buyer's own orders only. */
@RestController
class BuyerOrdersController {

    private final OrderService service;

    BuyerOrdersController(OrderService service) {
        this.service = service;
    }

    @GetMapping("/api/me/orders")
    List<OrderViews.OrderSummary> orders(@AuthenticationPrincipal SessionAccount buyer) {
        return service.buyerOrders(buyer.accountId());
    }

    @GetMapping("/api/me/orders/{number}")
    OrderViews.OrderDetails order(@AuthenticationPrincipal SessionAccount buyer, @PathVariable String number) {
        return service.buyerOrder(buyer.accountId(), number);
    }
}
