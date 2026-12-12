package ua.fulla.orders;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonInclude.Include;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import ua.fulla.orders.OrderValues.BrandOrderStatus;
import ua.fulla.orders.OrderValues.DeliveryMethod;
import ua.fulla.orders.OrderValues.PaymentMethod;
import ua.fulla.orders.OrderValues.PaymentStatus;
import ua.fulla.payments.PaymentRedirect;

/** The JSON of the order endpoints (ADR-0029, api.md «Checkout»). */
final class OrderViews {

    private OrderViews() {}

    record Contact(String firstName, String lastName, String phone, String email) {}

    record Delivery(
            DeliveryMethod method,
            String cityName,
            @JsonInclude(Include.NON_NULL) String warehouseName,
            @JsonInclude(Include.NON_NULL) String address) {}

    record ItemView(
            UUID productId,
            String name,
            String size,
            @JsonInclude(Include.NON_EMPTY) String color,
            @JsonInclude(Include.NON_NULL) String sku,
            @JsonInclude(Include.NON_NULL) String photoUrl,
            int priceUah,
            int quantity) {}

    record BrandOrderView(
            UUID id,
            String brandName,
            BrandOrderStatus status,
            int subtotalUah,
            @JsonInclude(Include.NON_NULL) String ttn,
            @JsonInclude(Include.NON_NULL) String trackingUrl,
            @JsonInclude(Include.NON_NULL) String cancelReason,
            List<ItemView> items) {}

    /** The buyer's view of one order (checkout result, «Мої замовлення»). */
    record OrderDetails(
            String number,
            Instant createdAt,
            Contact contact,
            Delivery delivery,
            PaymentMethod paymentMethod,
            PaymentStatus paymentStatus,
            int totalUah,
            /** Until when the stock waits for the card payment; only while PENDING. */
            @JsonInclude(Include.NON_NULL) Instant reservedUntil,
            List<BrandOrderView> brandOrders,
            /** «Знижки й акції»: the lines at their prices, then each discount as it was applied. */
            int itemsUah,
            List<Discounts.Discount> discounts) {}

    record BrandStatus(String brandName, BrandOrderStatus status, @JsonInclude(Include.NON_NULL) String ttn) {}

    record OrderSummary(
            String number,
            Instant createdAt,
            PaymentMethod paymentMethod,
            PaymentStatus paymentStatus,
            int totalUah,
            int itemCount,
            List<BrandStatus> brands) {}

    record BrandOrderSummary(
            UUID id,
            String orderNumber,
            Instant createdAt,
            BrandOrderStatus status,
            int subtotalUah,
            int itemCount,
            String buyerName,
            PaymentMethod paymentMethod,
            PaymentStatus paymentStatus) {}

    /** {@code newCount}: brand orders still NEW (the cabinet badge). Newest first. */
    record BrandOrderList(int newCount, List<BrandOrderSummary> orders) {}

    record BrandOrderDetails(
            UUID id,
            String orderNumber,
            Instant createdAt,
            BrandOrderStatus status,
            int subtotalUah,
            Contact contact,
            Delivery delivery,
            PaymentMethod paymentMethod,
            PaymentStatus paymentStatus,
            @JsonInclude(Include.NON_NULL) String ttn,
            @JsonInclude(Include.NON_NULL) String trackingUrl,
            @JsonInclude(Include.NON_NULL) String cancelReason,
            List<ItemView> items) {}

    /**
     * Sales of a brand in a period (Kyiv dates, both inclusive): brand orders that are not
     * cancelled and are paid or cash on delivery. Settlements with brands stay outside FULLA.
     */
    record SalesReport(LocalDate from, LocalDate to, int ordersCount, int itemsCount, long salesUah,
            long deliveredUah) {}

    /** The answer of POST /api/checkout/orders: where to go next. */
    record Placed(String orderNumber, PaymentStatus paymentStatus, int totalUah,
            @JsonInclude(Include.NON_NULL) PaymentRedirect payment) {}
}
