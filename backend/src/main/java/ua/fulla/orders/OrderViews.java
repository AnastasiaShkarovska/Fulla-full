package ua.fulla.orders;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonInclude.Include;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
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
            int quantity,
            /**
             * «Під мірки»: sewn to {@code measurements} (cm by key) with the buyer's comment, in
             * {@code leadTimeMinDays}–{@code leadTimeMaxDays} days. Only in the buyer's own order
             * and the brand's own brand order.
             */
            boolean tailored,
            @JsonInclude(Include.NON_NULL) java.util.Map<String, java.math.BigDecimal> measurements,
            @JsonInclude(Include.NON_NULL) String measurementComment,
            @JsonInclude(Include.NON_NULL) Integer leadTimeMinDays,
            @JsonInclude(Include.NON_NULL) Integer leadTimeMaxDays) {}

    /**
     * One brand's part. Since ADR-0033 each part is paid separately into the brand's LiqPay:
     * {@code paymentStatus}, {@code amountUah} (what is paid for it) and, while PENDING, until when
     * its stock waits.
     */
    record BrandOrderView(
            UUID id,
            String brandName,
            BrandOrderStatus status,
            int subtotalUah,
            PaymentStatus paymentStatus,
            int amountUah,
            @JsonInclude(Include.NON_NULL) Instant reservedUntil,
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

    record BrandStatus(String brandName, BrandOrderStatus status, @JsonInclude(Include.NON_NULL) String ttn,
            PaymentStatus paymentStatus) {}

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

    /** One brand's payment of a card order («Оплата 1 з 2: <бренд>»), in the order they are paid. */
    record BrandPayment(UUID brandOrderId, String brandName, int amountUah, PaymentStatus paymentStatus) {}

    /**
     * The answer of POST /api/checkout/orders: where to go next. A card order: {@code payment} is
     * the first brand's payment, {@code brandPayments} all of them (ADR-0033).
     */
    record Placed(String orderNumber, PaymentStatus paymentStatus, int totalUah,
            @JsonInclude(Include.NON_NULL) PaymentRedirect payment,
            List<BrandPayment> brandPayments) {}

    /**
     * POST /api/checkout/quote and /promo: the quote (orders.Discounts) and the payment methods every
     * brand of the cart accepts (ADR-0033).
     */
    record QuoteView(@JsonUnwrapped Discounts.Quote quote, List<PaymentMethod> paymentMethods) {}

    /** One month of «Статистика»: {@code month} is {@code YYYY-MM} (Kyiv). */
    record MonthStats(String month, int orders, int paid, int delivered, long paidUah, long clicks, long likes) {}

    /**
     * The commission placeholder (ADR-0033): nothing is charged while {@code enabled} is false, so
     * {@code chargedUah} is 0.
     */
    record Commission(boolean enabled, java.math.BigDecimal ratePercent,
            @JsonInclude(Include.NON_NULL) LocalDate freeUntil, long chargedUah) {}

    /** GET /api/brand/stats: the last 12 months, newest first, and the commission placeholder. */
    record BrandStats(List<MonthStats> months, Commission commission) {}
}
