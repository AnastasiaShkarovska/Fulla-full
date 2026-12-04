package ua.fulla.orders;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import ua.fulla.brandauth.BrandAuthService;
import ua.fulla.cart.CartService;
import ua.fulla.common.ApiException;
import ua.fulla.common.CheckoutProperties;
import ua.fulla.common.ErrorCode;
import ua.fulla.common.GuestToken;
import ua.fulla.common.SessionAccount;
import ua.fulla.common.SessionAccount.AccountType;
import ua.fulla.delivery.DeliveryService;
import ua.fulla.orders.OrderRepository.BrandOrderRow;
import ua.fulla.orders.OrderRepository.ItemRow;
import ua.fulla.orders.OrderRepository.OrderRow;
import ua.fulla.orders.OrderValues.BrandOrderStatus;
import ua.fulla.orders.OrderValues.PaymentMethod;
import ua.fulla.orders.OrderValues.PaymentStatus;
import ua.fulla.orders.OrderViews.BrandOrderView;
import ua.fulla.orders.OrderViews.ItemView;
import ua.fulla.orders.OrderViews.OrderDetails;
import ua.fulla.payments.PaymentOutcomeEvent;
import ua.fulla.payments.PaymentRedirect;
import ua.fulla.payments.PaymentService;
import ua.fulla.products.VariantOffer;
import ua.fulla.products.VariantService;

/**
 * Orders (ADR-0029): placing one from the cart, the card payment's result, the 15-minute
 * reservation, «Мої замовлення» and the brand's part of each order. Stock is taken when the
 * order is placed (one conditional UPDATE per size) and given back once: when the card payment
 * fails or its time runs out, or when a brand cancels its part.
 */
@Service
public class OrderService {

    private static final Logger log = LoggerFactory.getLogger(OrderService.class);
    static final ZoneId KYIV = ZoneId.of("Europe/Kyiv");
    private static final List<PaymentStatus> RETRYABLE = List.of(PaymentStatus.PENDING, PaymentStatus.FAILED);

    private final OrderRepository repository;
    private final CartService carts;
    private final VariantService variants;
    private final PaymentService payments;
    private final OrderMailer mailer;
    private final GuestToken guestToken;
    private final CheckoutProperties checkout;
    private final BrandAuthService brandAccounts;

    OrderService(OrderRepository repository, CartService carts, VariantService variants, PaymentService payments,
            OrderMailer mailer, GuestToken guestToken, CheckoutProperties checkout, BrandAuthService brandAccounts) {
        this.repository = repository;
        this.carts = carts;
        this.variants = variants;
        this.payments = payments;
        this.mailer = mailer;
        this.guestToken = guestToken;
        this.checkout = checkout;
        this.brandAccounts = brandAccounts;
    }

    /** {@code FUL-2026-000123}: the year of the order (Kyiv) and the sequence number. */
    static String orderNumber(int year, long sequence) {
        return String.format("FUL-%04d-%06d", year, sequence);
    }

    /**
     * Places the order from the cart of this buyer or browser. Everything is checked again
     * against the database: each line can still be bought, the stock, and the total the buyer
     * saw ({@code 409 PRICE_CHANGED} otherwise). One brand order per brand.
     */
    @Transactional
    OrderViews.Placed place(SessionAccount account, HttpServletRequest request, HttpServletResponse response,
            CheckoutForm form) {
        CheckoutForm.Valid valid = form.validate();
        CartService.CheckoutCart cart = carts.checkoutCart(account, request, response)
            .filter(c -> !c.quantities().isEmpty())
            .orElseThrow(() -> new ApiException(HttpStatus.CONFLICT, ErrorCode.CART_EMPTY, "The cart is empty"));

        Map<UUID, VariantOffer> offers = variants.offers(cart.quantities().keySet());
        int total = 0;
        for (Map.Entry<UUID, Integer> line : cart.quantities().entrySet()) {
            VariantOffer offer = offers.get(line.getKey());
            if (offer == null || !offer.purchasable()) {
                throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PRODUCT_UNAVAILABLE,
                    "A product in the cart can't be bought any more");
            }
            if (!offer.hasStockFor(line.getValue())) {
                throw outOfStock();
            }
            total += offer.priceUah() * line.getValue();
        }
        if (total != valid.expectedTotalUah()) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PRICE_CHANGED,
                "The total is now " + total + " UAH");
        }
        // Sorted by ID, so two orders never wait for each other's rows (no deadlock).
        List<UUID> sorted = cart.quantities().keySet().stream().sorted().toList();
        for (UUID variantId : sorted) {
            if (!variants.take(variantId, cart.quantities().get(variantId))) {
                throw outOfStock(); // the transaction gives back what was taken
            }
        }

        boolean card = valid.paymentMethod() == PaymentMethod.CARD;
        PaymentStatus status = card ? PaymentStatus.PENDING : PaymentStatus.COD;
        String number = orderNumber(LocalDate.now(KYIV).getYear(), repository.nextNumber());
        UUID buyerId = isBuyer(account) ? account.accountId() : null;
        UUID guest = buyerId == null ? guestToken.getOrCreate(request, response) : guestToken.read(request).orElse(null);
        Instant reservedUntil = card ? Instant.now().plus(checkout.reservationTtl()) : null;
        UUID orderId = repository.insertOrder(number, buyerId, guest, valid, status, total, reservedUntil);

        Map<UUID, List<VariantOffer>> byBrand = new LinkedHashMap<>();
        UUID demoOwner = null;
        for (UUID variantId : cart.quantities().keySet()) {
            VariantOffer offer = offers.get(variantId);
            UUID brandId = offer.brandId();
            if (brandId == null) {
                // Only a dev demo import card is purchasable without a brand (CheckoutProperties
                // .demoImportPurchasable): its brand order goes to the demo account.
                if (demoOwner == null) {
                    demoOwner = brandAccounts.demoImportOrdersAccount();
                }
                brandId = demoOwner;
            }
            byBrand.computeIfAbsent(brandId, k -> new ArrayList<>()).add(offer);
        }
        for (Map.Entry<UUID, List<VariantOffer>> brand : byBrand.entrySet()) {
            int subtotal = brand.getValue().stream()
                .mapToInt(o -> o.priceUah() * cart.quantities().get(o.variantId())).sum();
            UUID brandOrderId = repository.insertBrandOrder(orderId, brand.getKey(), subtotal);
            for (VariantOffer o : brand.getValue()) {
                repository.insertItem(brandOrderId, new ItemRow(brandOrderId, o.productId(), o.variantId(),
                    o.productName(), o.size(), o.color(), o.sku(), o.photoUrl(), o.priceUah(),
                    cart.quantities().get(o.variantId())));
            }
        }
        carts.removeLines(cart.cartId(), cart.quantities().keySet());
        log.info("Order {} placed: {} brand order(s), {} UAH, {}", number, byBrand.size(), total, status);

        PaymentRedirect redirect = null;
        if (card) {
            redirect = payments.start(orderId, number, total);
        } else {
            notifyConfirmed(orderId);
        }
        return new OrderViews.Placed(number, status, total, redirect);
    }

    /** The order of this buyer or (guest) browser; anybody else's looks unknown. */
    @Transactional(readOnly = true)
    OrderDetails ownOrder(SessionAccount account, HttpServletRequest request, String number) {
        return details(owned(account, request, number));
    }

    /**
     * «Спробувати ще раз»: a new card payment of an unpaid order. When its stock was released
     * (time ran out, the payment failed) it is taken again, or {@code 409 OUT_OF_STOCK}.
     */
    @Transactional
    PaymentRedirect retryPayment(SessionAccount account, HttpServletRequest request, String number) {
        OrderRow order = owned(account, request, number);
        if (order.paymentMethod() != PaymentMethod.CARD || !RETRYABLE.contains(order.paymentStatus())) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.INVALID_STATE, "The order needs no payment");
        }
        if (order.stockReleasedAt() != null) {
            for (ItemRow item : repository.heldItems(order.id())) {
                if (!variants.take(item.variantId(), item.quantity())) {
                    throw outOfStock();
                }
            }
            repository.renewReservation(order.id(), Instant.now().plus(checkout.reservationTtl()));
        } else if (order.paymentStatus() == PaymentStatus.FAILED) {
            repository.renewReservation(order.id(), Instant.now().plus(checkout.reservationTtl()));
        }
        return payments.start(order.id(), order.number(), order.totalUah());
    }

    /** The result of a card payment (PaymentService, in the callback's transaction). */
    @EventListener
    @Transactional
    public void onPaymentOutcome(PaymentOutcomeEvent event) {
        OrderRow order = repository.findById(event.orderId()).orElseThrow();
        switch (event.outcome()) {
            case PAID -> {
                if (order.stockReleasedAt() != null) {
                    // Paid after the 15 minutes: take the stock again if it is still there.
                    boolean all = true;
                    for (ItemRow item : repository.heldItems(order.id())) {
                        all &= variants.take(item.variantId(), item.quantity());
                    }
                    repository.stockTakenAgain(order.id());
                    if (!all) {
                        log.error("Order {} was paid after its reservation and a size is sold out:"
                            + " the brand has to cancel that part and the money must be refunded", order.number());
                    }
                }
                if (repository.changePaymentStatus(order.id(), PaymentStatus.PAID,
                        PaymentStatus.PENDING, PaymentStatus.FAILED)) {
                    log.info("Order {} is paid", order.number());
                    notifyConfirmed(order.id());
                }
            }
            case FAILED -> {
                if (repository.changePaymentStatus(order.id(), PaymentStatus.FAILED, PaymentStatus.PENDING)) {
                    releaseStock(order.id());
                    log.info("Order {}: the card payment failed, stock released", order.number());
                }
            }
            case REFUNDED -> {
                if (repository.changePaymentStatus(order.id(), PaymentStatus.REFUNDED, PaymentStatus.PAID)) {
                    for (UUID brandOrderId : repository.cancelUnsent(order.id(), "Кошти повернуто покупцю")) {
                        giveBack(repository.itemsOfBrandOrder(brandOrderId));
                    }
                    log.info("Order {} was refunded", order.number());
                }
            }
            case PENDING -> { }
        }
    }

    /** The reservation job: card orders unpaid after 15 minutes give their stock back. */
    @Transactional
    public int releaseExpired() {
        List<UUID> expired = repository.expireReservations();
        for (UUID orderId : expired) {
            giveBack(repository.heldItems(orderId));
        }
        if (!expired.isEmpty()) {
            log.info("Released the stock of {} unpaid order(s)", expired.size());
        }
        return expired.size();
    }

    // ---------- «Мої замовлення» ----------

    @Transactional(readOnly = true)
    List<OrderViews.OrderSummary> buyerOrders(UUID buyerId) {
        return repository.ofBuyer(buyerId).stream().map(order -> {
            List<BrandOrderRow> brandOrders = repository.brandOrdersOf(order.id());
            int items = repository.itemsOfOrder(order.id()).stream().mapToInt(ItemRow::quantity).sum();
            return new OrderViews.OrderSummary(order.number(), order.createdAt(), order.paymentMethod(),
                order.paymentStatus(), order.totalUah(), items, brandOrders.stream()
                    .map(bo -> new OrderViews.BrandStatus(bo.brandName(), bo.status(), bo.ttn())).toList());
        }).toList();
    }

    @Transactional(readOnly = true)
    OrderDetails buyerOrder(UUID buyerId, String number) {
        return details(repository.findByNumber(number)
            .filter(o -> buyerId.equals(o.buyerId()))
            .orElseThrow(OrderService::notFound));
    }

    // ---------- the brand cabinet ----------

    @Transactional(readOnly = true)
    OrderViews.BrandOrderList brandOrders(UUID brandId) {
        List<BrandOrderRow> rows = repository.visibleOfBrand(brandId);
        Map<UUID, OrderRow> orders = new LinkedHashMap<>();
        List<OrderViews.BrandOrderSummary> list = new ArrayList<>();
        for (BrandOrderRow bo : rows) {
            OrderRow order = orders.computeIfAbsent(bo.orderId(), id -> repository.findById(id).orElseThrow());
            list.add(new OrderViews.BrandOrderSummary(bo.id(), order.number(), bo.createdAt(), bo.status(),
                bo.subtotalUah(), repository.itemCount(bo.id()), order.firstName() + " " + order.lastName(),
                order.paymentMethod(), order.paymentStatus()));
        }
        int newCount = (int) rows.stream().filter(bo -> bo.status() == BrandOrderStatus.NEW).count();
        return new OrderViews.BrandOrderList(newCount, list);
    }

    @Transactional(readOnly = true)
    OrderViews.BrandOrderDetails brandOrder(UUID brandId, UUID id) {
        return brandDetails(repository.visibleBrandOrder(brandId, id).orElseThrow(OrderService::notFound));
    }

    @Transactional
    OrderViews.BrandOrderDetails confirm(UUID brandId, UUID id) {
        step(brandId, id, BrandOrderStatus.CONFIRMED, List.of(BrandOrderStatus.NEW), null, null);
        return brandOrder(brandId, id);
    }

    @Transactional
    OrderViews.BrandOrderDetails cancel(UUID brandId, UUID id, String reason) {
        String clean = reason == null ? "" : reason.strip();
        if (clean.isEmpty() || clean.length() > 500) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.CANCEL_REASON_REQUIRED,
                "Give the reason (1 to 500 characters)", Map.of("reason", ErrorCode.CANCEL_REASON_REQUIRED));
        }
        step(brandId, id, BrandOrderStatus.CANCELLED,
            List.of(BrandOrderStatus.NEW, BrandOrderStatus.CONFIRMED), null, clean);
        BrandOrderRow bo = repository.visibleBrandOrder(brandId, id).orElseThrow();
        OrderRow order = repository.findById(bo.orderId()).orElseThrow();
        if (order.stockReleasedAt() == null) {
            giveBack(repository.itemsOfBrandOrder(id));
        }
        if (order.paymentStatus() == PaymentStatus.PAID) {
            log.warn("Order {}: {} cancelled a paid part ({} UAH): refund it in the provider's cabinet",
                order.number(), bo.brandName(), bo.subtotalUah());
        }
        afterCommit(() -> mailer.cancelled(order.email(), order.number(), bo.brandName(), clean));
        return brandOrder(brandId, id);
    }

    @Transactional
    OrderViews.BrandOrderDetails ship(UUID brandId, UUID id, String ttn) {
        String clean = ttn == null ? "" : ttn.replaceAll("\\s", "");
        if (!clean.matches("\\d{14}")) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.TTN_INVALID,
                "The TTN is 14 digits", Map.of("ttn", ErrorCode.TTN_INVALID));
        }
        step(brandId, id, BrandOrderStatus.SHIPPED, List.of(BrandOrderStatus.CONFIRMED), clean, null);
        BrandOrderRow bo = repository.visibleBrandOrder(brandId, id).orElseThrow();
        OrderRow order = repository.findById(bo.orderId()).orElseThrow();
        afterCommit(() -> mailer.shipped(order.email(), order.number(), bo.brandName(), clean,
            DeliveryService.trackingUrl(clean)));
        return brandOrder(brandId, id);
    }

    @Transactional
    OrderViews.BrandOrderDetails deliver(UUID brandId, UUID id) {
        step(brandId, id, BrandOrderStatus.DELIVERED, List.of(BrandOrderStatus.SHIPPED), null, null);
        return brandOrder(brandId, id);
    }

    @Transactional(readOnly = true)
    OrderViews.SalesReport report(UUID brandId, LocalDate from, LocalDate to) {
        if (from == null || to == null || to.isBefore(from) || from.plusYears(5).isBefore(to)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED,
                "from and to are dates, from <= to, at most 5 years apart");
        }
        OrderRepository.SalesRow row = repository.sales(brandId, from.atStartOfDay(KYIV).toInstant(),
            to.plusDays(1).atStartOfDay(KYIV).toInstant());
        return new OrderViews.SalesReport(from, to, row.orders(), row.items(), row.sales(), row.delivered());
    }

    // ---------- helpers ----------

    private void step(UUID brandId, UUID id, BrandOrderStatus to, List<BrandOrderStatus> from, String ttn,
            String reason) {
        if (!repository.transition(brandId, id, to, from, ttn, reason)) {
            // Re-read to choose the answer (T-1 style): not the brand's (404) or not from this status (409).
            repository.visibleBrandOrder(brandId, id).orElseThrow(OrderService::notFound);
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.INVALID_STATE,
                "The order can't go to " + to + " from its current status");
        }
    }

    private OrderRow owned(SessionAccount account, HttpServletRequest request, String number) {
        UUID guest = guestToken.read(request).orElse(null);
        return repository.findByNumber(number)
            .filter(o -> (isBuyer(account) && account.accountId().equals(o.buyerId()))
                || (guest != null && guest.equals(o.guestToken())))
            .orElseThrow(OrderService::notFound);
    }

    private OrderDetails details(OrderRow order) {
        Map<UUID, List<ItemRow>> items = repository.itemsOfOrder(order.id()).stream()
            .collect(Collectors.groupingBy(ItemRow::brandOrderId, LinkedHashMap::new, Collectors.toList()));
        List<BrandOrderView> brandOrders = repository.brandOrdersOf(order.id()).stream()
            .map(bo -> new BrandOrderView(bo.id(), bo.brandName(), bo.status(), bo.subtotalUah(), bo.ttn(),
                DeliveryService.trackingUrl(bo.ttn()), bo.cancelReason(),
                items.getOrDefault(bo.id(), List.of()).stream().map(OrderService::itemView).toList()))
            .sorted(Comparator.comparing(BrandOrderView::brandName))
            .toList();
        return new OrderDetails(order.number(), order.createdAt(), contact(order), delivery(order),
            order.paymentMethod(), order.paymentStatus(), order.totalUah(),
            order.paymentStatus() == PaymentStatus.PENDING ? order.reservedUntil() : null, brandOrders);
    }

    private OrderViews.BrandOrderDetails brandDetails(BrandOrderRow bo) {
        OrderRow order = repository.findById(bo.orderId()).orElseThrow();
        return new OrderViews.BrandOrderDetails(bo.id(), order.number(), bo.createdAt(), bo.status(),
            bo.subtotalUah(), contact(order), delivery(order), order.paymentMethod(), order.paymentStatus(),
            bo.ttn(), DeliveryService.trackingUrl(bo.ttn()), bo.cancelReason(),
            repository.itemsOfBrandOrder(bo.id()).stream().map(OrderService::itemView).toList());
    }

    private static OrderViews.Contact contact(OrderRow order) {
        return new OrderViews.Contact(order.firstName(), order.lastName(), order.phone(), order.email());
    }

    private static OrderViews.Delivery delivery(OrderRow order) {
        return new OrderViews.Delivery(order.deliveryMethod(), order.cityName(), order.warehouseName(),
            order.address());
    }

    private static ItemView itemView(ItemRow item) {
        return new ItemView(item.productId(), item.productName(), item.size(), item.color(), item.sku(),
            item.photoUrl(), item.unitPriceUah(), item.quantity());
    }

    /** Letters of a confirmed order (cash on delivery: at once; card: when paid), after the commit. */
    private void notifyConfirmed(UUID orderId) {
        OrderDetails order = details(repository.findById(orderId).orElseThrow());
        Map<UUID, String> brandEmails = repository.brandOrdersOf(orderId).stream()
            .collect(Collectors.toMap(BrandOrderRow::id, BrandOrderRow::brandEmail));
        afterCommit(() -> {
            mailer.orderConfirmed(order);
            for (BrandOrderView bo : order.brandOrders()) {
                mailer.newBrandOrder(brandEmails.get(bo.id()), order.number(), bo);
            }
        });
    }

    private void releaseStock(UUID orderId) {
        if (repository.claimStockRelease(orderId)) {
            giveBack(repository.heldItems(orderId));
        }
    }

    private void giveBack(List<ItemRow> items) {
        for (ItemRow item : items) {
            variants.giveBack(item.variantId(), item.quantity());
        }
    }

    private static void afterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    safely(action);
                }
            });
        } else {
            safely(action);
        }
    }

    private static void safely(Runnable action) {
        try {
            action.run();
        } catch (RuntimeException e) {
            log.error("Could not send an order letter", e);
        }
    }

    private static boolean isBuyer(SessionAccount account) {
        return account != null && account.accountType() == AccountType.BUYER && Objects.nonNull(account.accountId());
    }

    private static ApiException outOfStock() {
        return new ApiException(HttpStatus.CONFLICT, ErrorCode.OUT_OF_STOCK, "Not enough items left");
    }

    private static ApiException notFound() {
        return new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Unknown order");
    }
}
