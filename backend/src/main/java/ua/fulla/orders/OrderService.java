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
import ua.fulla.common.Measurements;
import ua.fulla.bonus.BonusService;
import ua.fulla.brandauth.BrandAuthService;
import ua.fulla.cart.CartService;
import ua.fulla.common.ApiException;
import ua.fulla.common.CheckoutProperties;
import ua.fulla.common.CommissionProperties;
import ua.fulla.common.PlatformDiscounts;
import ua.fulla.common.ErrorCode;
import ua.fulla.common.GuestToken;
import ua.fulla.common.SessionAccount;
import ua.fulla.common.SessionAccount.AccountType;
import ua.fulla.delivery.DeliveryService;
import ua.fulla.feed.LuckyService;
import ua.fulla.orders.OrderRepository.BrandOrderRow;
import ua.fulla.orders.OrderRepository.ItemRow;
import ua.fulla.orders.OrderRepository.OrderRow;
import ua.fulla.orders.OrderValues.BrandOrderStatus;
import ua.fulla.orders.OrderValues.PaymentMethod;
import ua.fulla.orders.OrderValues.PaymentStatus;
import ua.fulla.orders.OrderViews.BrandOrderView;
import ua.fulla.orders.OrderViews.ItemView;
import ua.fulla.orders.OrderViews.OrderDetails;
import ua.fulla.payments.PaymentCapability;
import ua.fulla.payments.PaymentOutcomeEvent;
import ua.fulla.payments.PaymentRedirect;
import ua.fulla.payments.PaymentService;
import ua.fulla.products.VariantOffer;
import ua.fulla.products.VariantService;
import ua.fulla.tryon.PlusService;

/**
 * Orders (ADR-0029, ADR-0033): placing one from the cart, the card payment of each brand's part
 * (into that brand's own LiqPay), the 15-minute reservation of each part, «Мої замовлення» and the
 * brand's part of each order. Stock is taken when the order is placed (one conditional UPDATE per
 * size) and given back once per brand order: when its card payment fails or its time runs out,
 * when it is refunded, or when the brand cancels it.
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
    private final PromoRepository promos;
    private final LuckyService lucky;
    private final PlusService plus;
    private final BonusService bonuses;
    private final PlatformDiscounts platform;
    private final CommissionProperties commission;

    OrderService(OrderRepository repository, CartService carts, VariantService variants, PaymentService payments,
            OrderMailer mailer, GuestToken guestToken, CheckoutProperties checkout, BrandAuthService brandAccounts,
            PromoRepository promos, LuckyService lucky, PlusService plus, BonusService bonuses,
            PlatformDiscounts platform, CommissionProperties commission) {
        this.platform = platform;
        this.commission = commission;
        this.promos = promos;
        this.lucky = lucky;
        this.plus = plus;
        this.bonuses = bonuses;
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

    // ---------- «Знижки й акції»: the quote ----------

    /**
     * {@code POST /api/checkout/quote} and {@code /promo}: what the cart costs now with the code
     * and the bonuses, every discount computed here (orders.Discounts). Lines that can't be
     * ordered now are left out, like the cart's total. Changes nothing.
     */
    @Transactional(readOnly = true)
    OrderViews.QuoteView quote(SessionAccount account, HttpServletRequest request, HttpServletResponse response,
            String promoCode, boolean useBonuses) {
        CartService.CheckoutCart cart = carts.checkoutCart(account, request, response)
            .filter(c -> !c.quantities().isEmpty())
            .orElseThrow(OrderService::cartEmpty);
        Map<UUID, VariantOffer> offers = variants.offers(cart.quantities().keySet());
        List<Discounts.Line> lines = new ArrayList<>();
        List<VariantOffer> orderable = new ArrayList<>();
        for (Map.Entry<UUID, Integer> line : cart.quantities().entrySet()) {
            VariantOffer offer = offers.get(line.getKey());
            if (offer != null && offer.buyable() && offer.hasStockFor(line.getValue())) {
                lines.add(new Discounts.Line(offer.productId(), offer.priceUah(), offer.oldPriceUah(), line.getValue()));
                orderable.add(offer);
            }
        }
        if (lines.isEmpty()) {
            throw cartEmpty();
        }
        UUID buyerId = isBuyer(account) ? account.accountId() : null;
        UUID guest = guestToken.read(request).orElse(null);
        Discounts.Quote quote = price(lines, buyerId, guest, null, CheckoutForm.normalizePromo(promoCode), useBonuses)
            .quote();
        return new OrderViews.QuoteView(quote, paymentMethods(orderable));
    }

    /** The payment methods every brand of these lines accepts (ADR-0033), card first. */
    static List<PaymentMethod> paymentMethods(List<VariantOffer> offers) {
        boolean card = offers.stream().allMatch(o -> o.payment().card());
        boolean cod = offers.stream().allMatch(o -> o.payment().cod());
        List<PaymentMethod> methods = new ArrayList<>();
        if (card) {
            methods.add(PaymentMethod.CARD);
        }
        if (cod) {
            methods.add(PaymentMethod.COD);
        }
        return methods;
    }

    private record Priced(Discounts.Quote quote, PromoRepository.PromoRow promo, Discounts.Lucky lucky) {}

    /**
     * The quote of these lines for this buyer (or guest): the code's checks
     * ({@code 404 PROMO_NOT_FOUND}, {@code 409 PROMO_EXPIRED / PROMO_ALREADY_USED / PROMO_MIN_ORDER}),
     * the buyer's active «Щасливий свайп», FULLA+ and the bonus balance.
     */
    private Priced price(List<Discounts.Line> lines, UUID buyerId, UUID guest, String email, String code,
            boolean useBonuses) {
        if (!platform.enabled()) {
            // ADR-0033: the brand gets the money, so FULLA's own discounts can't apply; the
            // brand's sale price is already in the lines.
            if (code != null) {
                throw promoError(HttpStatus.NOT_FOUND, ErrorCode.PROMO_NOT_FOUND,
                    "Promo codes are off while payments go to the brands");
            }
            return new Priced(Discounts.quote(lines, null, null, false, null, false), null, null);
        }
        PromoRepository.PromoRow row = code == null ? null : checkPromo(code, buyerId, guest, email);
        Discounts.Promo promo = row == null ? null
            : new Discounts.Promo(row.code(), row.percent(), row.amountUah(), row.minOrderUah());
        Discounts.Lucky luck = buyerId == null ? null
            : lucky.active(buyerId).map(o -> new Discounts.Lucky(o.productId(), o.percent())).orElse(null);
        boolean plusActive = buyerId != null && plus.isActive(buyerId);
        Integer balance = buyerId == null ? null : bonuses.balance(buyerId);
        try {
            Discounts.Quote quote = Discounts.quote(lines, luck, promo, plusActive, balance, useBonuses);
            return new Priced(quote, row, quote.amount(Discounts.Kind.LUCKY) > 0 ? luck : null);
        } catch (Discounts.BelowMinimum e) {
            throw promoError(HttpStatus.CONFLICT, ErrorCode.PROMO_MIN_ORDER,
                "The order is below " + row.minOrderUah() + " UAH");
        }
    }

    private PromoRepository.PromoRow checkPromo(String code, UUID buyerId, UUID guest, String email) {
        PromoRepository.PromoRow row = promos.find(code).filter(PromoRepository.PromoRow::active)
            .orElseThrow(() -> promoError(HttpStatus.NOT_FOUND, ErrorCode.PROMO_NOT_FOUND, "Unknown promo code"));
        if (!row.current(Instant.now())) {
            throw promoError(HttpStatus.CONFLICT, ErrorCode.PROMO_EXPIRED, "The promo code is not valid now");
        }
        if (row.firstOrderOnly() && (buyerId != null || guest != null || email != null)
                && promos.hasOrders(buyerId, guest, email)) {
            throw promoError(HttpStatus.CONFLICT, ErrorCode.PROMO_ALREADY_USED, "The code is for a first order only");
        }
        return row;
    }

    private static ApiException promoError(HttpStatus status, ErrorCode code, String message) {
        return new ApiException(status, code, message, Map.of("promoCode", code));
    }

    /**
     * Places the order from the cart of this buyer or browser. Everything is checked again
     * against the database: each line can still be bought, the stock, the promo code, and the
     * total the buyer saw ({@code 409 PRICE_CHANGED} otherwise). Every discount is computed here
     * (orders.Discounts); the code's use, the «Щасливий свайп» and the spent bonuses are taken in
     * the same transaction. One brand order per brand.
     */
    @Transactional
    OrderViews.Placed place(SessionAccount account, HttpServletRequest request, HttpServletResponse response,
            CheckoutForm form) {
        CheckoutForm.Valid valid = form.validate();
        CartService.CheckoutCart cart = carts.checkoutCart(account, request, response)
            .filter(c -> !c.quantities().isEmpty())
            .orElseThrow(OrderService::cartEmpty);

        Map<UUID, VariantOffer> offers = variants.offers(cart.quantities().keySet());
        // Only the lines that can be ordered now go into the order, like the cart's total and the
        // quote; the others stay in the cart (the cart shows why). None left = an empty cart.
        Map<UUID, Integer> quantities = new LinkedHashMap<>();
        List<Discounts.Line> lines = new ArrayList<>();
        for (Map.Entry<UUID, Integer> line : cart.quantities().entrySet()) {
            VariantOffer offer = offers.get(line.getKey());
            if (offer == null || !offer.buyable() || !offer.hasStockFor(line.getValue())
                    || !CartService.measuredReady(offer, cart.measured().get(line.getKey()))) {
                continue;
            }
            quantities.put(line.getKey(), line.getValue());
            lines.add(new Discounts.Line(offer.productId(), offer.priceUah(), offer.oldPriceUah(), line.getValue()));
        }
        if (lines.isEmpty()) {
            throw cartEmpty();
        }
        List<VariantOffer> orderable = quantities.keySet().stream().map(offers::get).toList();
        if (!paymentMethods(orderable).contains(valid.paymentMethod())) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PAYMENT_METHOD_UNAVAILABLE,
                "A brand in the cart does not accept " + valid.paymentMethod(),
                Map.of("paymentMethod", ErrorCode.PAYMENT_METHOD_UNAVAILABLE));
        }
        UUID buyerId = isBuyer(account) ? account.accountId() : null;
        UUID guest = buyerId == null ? guestToken.getOrCreate(request, response) : guestToken.read(request).orElse(null);
        if (buyerId != null) {
            // The balance, the lucky offer and the first-order check can't change under us.
            bonuses.lock(buyerId);
        }
        Priced priced = price(lines, buyerId, guest, valid.email(), valid.promoCode(), valid.useBonuses());
        Discounts.Quote quote = priced.quote();
        int total = quote.totalUah();
        if (total != valid.expectedTotalUah()) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PRICE_CHANGED,
                "The total is now " + total + " UAH");
        }
        // Sorted by ID, so two orders never wait for each other's rows (no deadlock).
        List<UUID> sorted = quantities.keySet().stream().sorted().toList();
        for (UUID variantId : sorted) {
            if (!variants.take(variantId, quantities.get(variantId))) {
                throw outOfStock(); // the transaction gives back what was taken
            }
        }

        boolean card = valid.paymentMethod() == PaymentMethod.CARD;
        PaymentStatus status = card ? PaymentStatus.PENDING : PaymentStatus.COD;
        String number = orderNumber(LocalDate.now(KYIV).getYear(), repository.nextNumber());
        // Each brand order holds its own reservation (ADR-0033); the order's columns stay empty.
        Instant reservedUntil = card ? Instant.now().plus(checkout.reservationTtl()) : null;
        UUID orderId = repository.insertOrder(number, buyerId, guest, valid, status, quote, null);
        if (priced.promo() != null && !promos.use(priced.promo().id())) {
            // Somebody took the last use between the check and now: the whole order is undone.
            throw promoError(HttpStatus.CONFLICT, ErrorCode.PROMO_EXPIRED, "The promo code was used up");
        }
        if (priced.lucky() != null && !lucky.use(buyerId, priced.lucky().productId(), orderId)) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PRICE_CHANGED, "The lucky offer has expired");
        }
        if (buyerId != null) {
            bonuses.spend(buyerId, orderId, quote.amount(Discounts.Kind.BONUS));
        }

        Map<UUID, List<VariantOffer>> byBrand = new LinkedHashMap<>();
        Map<String, UUID> demoOwners = new LinkedHashMap<>();
        for (UUID variantId : quantities.keySet()) {
            VariantOffer offer = offers.get(variantId);
            UUID brandId = offer.brandId();
            if (brandId == null) {
                // Only a dev demo import card is purchasable without a brand (CheckoutProperties
                // .demoImportPurchasable): its brand order goes to the demo account of its brand
                // (the name on its card), so each imported brand confirms and ships its own part.
                String name = offer.brandName() == null ? "" : offer.brandName().strip();
                brandId = demoOwners.computeIfAbsent(name.toLowerCase(java.util.Locale.ROOT),
                    k -> brandAccounts.demoImportOrdersAccount(name));
            }
            byBrand.computeIfAbsent(brandId, k -> new ArrayList<>()).add(offer);
        }
        Map<UUID, Integer> subtotals = new LinkedHashMap<>();
        for (Map.Entry<UUID, List<VariantOffer>> brand : byBrand.entrySet()) {
            subtotals.put(brand.getKey(), brand.getValue().stream()
                .mapToInt(o -> o.priceUah() * quantities.get(o.variantId())).sum());
        }
        Map<UUID, Integer> amounts = split(total, subtotals);
        for (Map.Entry<UUID, List<VariantOffer>> brand : byBrand.entrySet()) {
            int subtotal = subtotals.get(brand.getKey());
            UUID brandOrderId = repository.insertBrandOrder(orderId, brand.getKey(), subtotal,
                amounts.get(brand.getKey()), status, reservedUntil);
            for (VariantOffer o : brand.getValue()) {
                CartService.Measured measured = o.tailored() ? cart.measured().get(o.variantId()) : null;
                repository.insertItem(brandOrderId, new ItemRow(brandOrderId, o.productId(), o.variantId(),
                    o.productName(), o.size(), o.color(), o.sku(), o.photoUrl(), o.priceUah(),
                    quantities.get(o.variantId()),
                    measured == null ? null : measured.measurementsJson(),
                    measured == null ? null : measured.comment(),
                    o.tailored() ? o.tailoring().leadTimeMinDays() : null,
                    o.tailored() ? o.tailoring().leadTimeMaxDays() : null));
            }
        }
        carts.removeLines(cart.cartId(), quantities.keySet());
        log.info("Order {} placed: {} brand order(s), {} UAH, {}", number, byBrand.size(), total, status);

        List<BrandOrderRow> parts = repository.brandOrdersOf(orderId);
        PaymentRedirect redirect = null;
        if (card) {
            redirect = payments.start(paymentStart(number, parts, parts.get(0)));
        } else {
            notifyConfirmed(orderId);
        }
        return new OrderViews.Placed(number, status, total, redirect, brandPayments(parts));
    }

    /**
     * What each brand order costs the buyer: its subtotal, or with FULLA's discounts on, the
     * order's total split in proportion to the subtotals (rounded down, the rest to the largest).
     */
    static Map<UUID, Integer> split(int total, Map<UUID, Integer> subtotals) {
        int all = subtotals.values().stream().mapToInt(Integer::intValue).sum();
        Map<UUID, Integer> amounts = new LinkedHashMap<>();
        if (all == total) {
            amounts.putAll(subtotals);
            return amounts;
        }
        int given = 0;
        UUID largest = null;
        for (Map.Entry<UUID, Integer> part : subtotals.entrySet()) {
            int amount = Math.max(1, (int) ((long) total * part.getValue() / all));
            amounts.put(part.getKey(), amount);
            given += amount;
            if (largest == null || part.getValue() > subtotals.get(largest)) {
                largest = part.getKey();
            }
        }
        amounts.merge(largest, total - given, Integer::sum);
        return amounts;
    }

    private static List<OrderViews.BrandPayment> brandPayments(List<BrandOrderRow> parts) {
        return parts.stream()
            .map(bo -> new OrderViews.BrandPayment(bo.id(), bo.brandName(), bo.amountUah(), bo.paymentStatus()))
            .toList();
    }

    private static PaymentService.BrandPaymentStart paymentStart(String number, List<BrandOrderRow> parts,
            BrandOrderRow part) {
        return new PaymentService.BrandPaymentStart(part.orderId(), part.id(), part.brandId(), number,
            part.brandName(), part.amountUah(), parts.indexOf(part) + 1, parts.size());
    }

    /** The order of this buyer or (guest) browser; anybody else's looks unknown. */
    @Transactional(readOnly = true)
    OrderDetails ownOrder(SessionAccount account, HttpServletRequest request, String number) {
        return details(owned(account, request, number));
    }

    /**
     * «Оплатити» one brand's part (ADR-0033): {@code brandOrderId}, or without it the first part
     * still unpaid. Its 15 minutes start again; when its stock was released (time ran out, the
     * payment failed) it is taken again, or {@code 409 OUT_OF_STOCK}.
     */
    @Transactional
    PaymentRedirect pay(SessionAccount account, HttpServletRequest request, String number, UUID brandOrderId) {
        OrderRow order = owned(account, request, number);
        List<BrandOrderRow> parts = repository.brandOrdersOf(order.id());
        BrandOrderRow part = parts.stream()
            .filter(bo -> brandOrderId == null ? RETRYABLE.contains(bo.paymentStatus()) : bo.id().equals(brandOrderId))
            .findFirst()
            .orElseThrow(() -> brandOrderId == null
                ? new ApiException(HttpStatus.CONFLICT, ErrorCode.INVALID_STATE, "The order needs no payment")
                : notFound());
        if (order.paymentMethod() != PaymentMethod.CARD || !RETRYABLE.contains(part.paymentStatus())
                || part.status() == BrandOrderStatus.CANCELLED) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.INVALID_STATE, "This part needs no payment");
        }
        if (part.stockReleasedAt() != null) {
            for (ItemRow item : repository.itemsOfBrandOrder(part.id()).stream()
                    .sorted(Comparator.comparing(ItemRow::variantId)).toList()) {
                if (!variants.take(item.variantId(), item.quantity())) {
                    throw outOfStock(); // the transaction gives back what was taken
                }
            }
        }
        repository.renewReservation(part.id(), Instant.now().plus(checkout.reservationTtl()));
        repository.syncPaymentStatus(order.id());
        return payments.start(paymentStart(order.number(), parts, part));
    }

    /**
     * The result of one brand's card payment (PaymentService, in the callback's transaction). The
     * amount was checked against the payment; here once more against the brand order.
     */
    @EventListener
    @Transactional
    public void onPaymentOutcome(PaymentOutcomeEvent event) {
        BrandOrderRow part = event.brandOrderId() == null ? null
            : repository.findBrandOrder(event.brandOrderId()).orElse(null);
        if (part == null || !part.orderId().equals(event.orderId())) {
            log.warn("Payment {} is not of a known brand order: ignored", event.paymentId());
            return;
        }
        OrderRow order = repository.findById(part.orderId()).orElseThrow();
        switch (event.outcome()) {
            case PAID -> {
                if (event.amountUah() != part.amountUah()) {
                    log.error("Order {}: {} was paid {} UAH instead of {}: not counted, check it by hand",
                        order.number(), part.brandName(), event.amountUah(), part.amountUah());
                    return;
                }
                if (part.stockReleasedAt() != null) {
                    // Paid after its 15 minutes: take the stock again if it is still there.
                    boolean all = true;
                    for (ItemRow item : repository.itemsOfBrandOrder(part.id())) {
                        all &= variants.take(item.variantId(), item.quantity());
                    }
                    repository.stockTakenAgain(part.id());
                    if (!all) {
                        log.error("Order {}: {} was paid after its reservation and a size is sold out:"
                            + " the brand has to cancel and refund it", order.number(), part.brandName());
                    }
                }
                if (repository.changePaymentStatus(part.id(), PaymentStatus.PAID,
                        PaymentStatus.PENDING, PaymentStatus.FAILED)) {
                    repository.syncPaymentStatus(order.id());
                    log.info("Order {}: the part of {} is paid", order.number(), part.brandName());
                    notifyBrandPaid(order.id(), part.id());
                }
            }
            case FAILED -> {
                if (repository.changePaymentStatus(part.id(), PaymentStatus.FAILED, PaymentStatus.PENDING)) {
                    releaseStock(part.id());
                    repository.syncPaymentStatus(order.id());
                    log.info("Order {}: the card payment of {} failed, its stock released", order.number(),
                        part.brandName());
                }
            }
            case REFUNDED -> {
                // The brand refunded in its own LiqPay cabinet (ADR-0033): the goods go back to stock.
                if (repository.changePaymentStatus(part.id(), PaymentStatus.REFUNDED, PaymentStatus.PAID)) {
                    repository.cancelIfUnsent(part.id(), "Кошти повернуто покупцю");
                    releaseStock(part.id());
                    repository.syncPaymentStatus(order.id());
                    if (order.buyerId() != null && repository.brandOrdersOf(order.id()).stream()
                            .allMatch(bo -> bo.status() == BrandOrderStatus.CANCELLED
                                || bo.paymentStatus() == PaymentStatus.REFUNDED)) {
                        bonuses.orderCancelled(order.buyerId(), order.id());
                    }
                    log.info("Order {}: the part of {} was refunded", order.number(), part.brandName());
                }
            }
            case PENDING -> { }
        }
    }

    /** The reservation job: brand orders unpaid after their 15 minutes give their stock back. */
    @Transactional
    public int releaseExpired() {
        List<OrderRepository.Expired> expired = repository.expireReservations();
        for (OrderRepository.Expired part : expired) {
            giveBack(repository.itemsOfBrandOrder(part.brandOrderId()));
        }
        expired.stream().map(OrderRepository.Expired::orderId).distinct().forEach(repository::syncPaymentStatus);
        if (!expired.isEmpty()) {
            log.info("Released the stock of {} unpaid brand order(s)", expired.size());
        }
        return expired.size();
    }

    // ---------- «Мої замовлення» ----------

    /**
     * «Для тебе» (feed.RecommendationsService): the products this buyer bought, the newest order
     * first; a brand's cancelled part and an order whose payment failed or was refunded don't count.
     */
    @Transactional(readOnly = true)
    public List<UUID> boughtProductIds(UUID buyerId) {
        return repository.boughtProductIds(buyerId);
    }

    @Transactional(readOnly = true)
    List<OrderViews.OrderSummary> buyerOrders(UUID buyerId) {
        return repository.ofBuyer(buyerId).stream().map(order -> {
            List<BrandOrderRow> brandOrders = repository.brandOrdersOf(order.id());
            int items = repository.itemsOfOrder(order.id()).stream().mapToInt(ItemRow::quantity).sum();
            return new OrderViews.OrderSummary(order.number(), order.createdAt(), order.paymentMethod(),
                order.paymentStatus(), order.totalUah(), items, brandOrders.stream()
                    .map(bo -> new OrderViews.BrandStatus(bo.brandName(), bo.status(), bo.ttn(), bo.paymentStatus()))
                    .toList());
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
                order.paymentMethod(), bo.paymentStatus()));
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
        releaseStock(id);
        if (bo.paymentStatus() == PaymentStatus.PAID) {
            log.warn("Order {}: {} cancelled a paid part ({} UAH): the brand refunds it in its LiqPay cabinet",
                order.number(), bo.brandName(), bo.amountUah());
        }
        if (order.buyerId() != null && repository.brandOrdersOf(order.id()).stream()
                .allMatch(other -> other.status() == BrandOrderStatus.CANCELLED)) {
            // The whole order is cancelled: its spent bonuses come back, its cashback is taken back.
            bonuses.orderCancelled(order.buyerId(), order.id());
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
        BrandOrderRow bo = repository.visibleBrandOrder(brandId, id).orElseThrow();
        OrderRow order = repository.findById(bo.orderId()).orElseThrow();
        if (platform.enabled() && order.buyerId() != null
                && (bo.paymentStatus() == PaymentStatus.PAID || bo.paymentStatus() == PaymentStatus.COD)) {
            // Cashback is FULLA's money: only with platform-funded discounts on (ADR-0033).
            bonuses.cashback(order.buyerId(), order.id(), bo.id(), bo.amountUah());
        }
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

    /**
     * «Статистика» (ADR-0033): the last 12 Kyiv months of brand_sales_stats, newest first, and the
     * commission placeholder (nothing is charged while it is off).
     */
    @Transactional(readOnly = true)
    OrderViews.BrandStats stats(UUID brandId) {
        LocalDate from = LocalDate.now(KYIV).withDayOfMonth(1).minusMonths(11);
        List<OrderViews.MonthStats> months = repository.monthlyStats(brandId, from).stream()
            .map(m -> new OrderViews.MonthStats(m.month().toString().substring(0, 7), m.orders(), m.paid(),
                m.delivered(), m.paidUah(), m.clicks(), m.likes()))
            .toList();
        return new OrderViews.BrandStats(months, new OrderViews.Commission(commission.enabled(),
            commission.ratePercent(), commission.freeUntil(), 0));
    }

    /** The discounts of a placed order, in the order they were applied. */
    private static List<Discounts.Discount> discounts(OrderRow order) {
        List<Discounts.Discount> list = new ArrayList<>();
        if (order.luckyDiscountUah() > 0) {
            list.add(new Discounts.Discount(Discounts.Kind.LUCKY, order.luckyDiscountUah(), LuckyService.PERCENT,
                null));
        }
        if (order.promoDiscountUah() > 0) {
            list.add(new Discounts.Discount(Discounts.Kind.PROMO, order.promoDiscountUah(), order.promoPercent(),
                order.promoCode()));
        }
        if (order.plusDiscountUah() > 0) {
            list.add(new Discounts.Discount(Discounts.Kind.PLUS, order.plusDiscountUah(), Discounts.PLUS_PERCENT,
                null));
        }
        if (order.bonusSpentUah() > 0) {
            list.add(new Discounts.Discount(Discounts.Kind.BONUS, order.bonusSpentUah(), null, null));
        }
        return list;
    }

    private static ApiException cartEmpty() {
        return new ApiException(HttpStatus.CONFLICT, ErrorCode.CART_EMPTY, "The cart is empty");
    }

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
            .map(bo -> new BrandOrderView(bo.id(), bo.brandName(), bo.status(), bo.subtotalUah(), bo.paymentStatus(),
                bo.amountUah(), bo.paymentStatus() == PaymentStatus.PENDING ? bo.reservedUntil() : null, bo.ttn(),
                DeliveryService.trackingUrl(bo.ttn()), bo.cancelReason(),
                items.getOrDefault(bo.id(), List.of()).stream().map(OrderService::itemView).toList()))
            .sorted(Comparator.comparing(BrandOrderView::brandName))
            .toList();
        Instant reservedUntil = brandOrders.stream()
            .filter(bo -> bo.paymentStatus() == PaymentStatus.PENDING && bo.reservedUntil() != null)
            .map(BrandOrderView::reservedUntil).min(Comparator.naturalOrder()).orElse(null);
        return new OrderDetails(order.number(), order.createdAt(), contact(order), delivery(order),
            order.paymentMethod(), order.paymentStatus(), order.totalUah(), reservedUntil, brandOrders,
            order.itemsUah(), discounts(order));
    }

    private OrderViews.BrandOrderDetails brandDetails(BrandOrderRow bo) {
        OrderRow order = repository.findById(bo.orderId()).orElseThrow();
        return new OrderViews.BrandOrderDetails(bo.id(), order.number(), bo.createdAt(), bo.status(),
            bo.subtotalUah(), contact(order), delivery(order), order.paymentMethod(), bo.paymentStatus(),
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
            item.photoUrl(), item.unitPriceUah(), item.quantity(), item.measurementsJson() != null,
            Measurements.fromJson(item.measurementsJson()), item.measurementComment(),
            item.leadTimeMinDays(), item.leadTimeMaxDays());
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

    /**
     * One brand's part is paid: its brand gets the new order at once; the buyer's confirmation
     * goes when the last part is paid.
     */
    private void notifyBrandPaid(UUID orderId, UUID brandOrderId) {
        OrderRow order = repository.findById(orderId).orElseThrow();
        OrderDetails details = details(order);
        BrandOrderRow part = repository.findBrandOrder(brandOrderId).orElseThrow();
        BrandOrderView view = details.brandOrders().stream().filter(bo -> bo.id().equals(brandOrderId))
            .findFirst().orElseThrow();
        boolean allPaid = order.paymentStatus() == PaymentStatus.PAID;
        afterCommit(() -> {
            mailer.newBrandOrder(part.brandEmail(), details.number(), view);
            if (allPaid) {
                mailer.orderConfirmed(details);
            }
        });
    }

    /** Gives one brand order's stock back, once. */
    private void releaseStock(UUID brandOrderId) {
        if (repository.claimStockRelease(brandOrderId)) {
            giveBack(repository.itemsOfBrandOrder(brandOrderId));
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
