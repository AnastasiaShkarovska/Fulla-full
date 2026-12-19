package ua.fulla.cart;

import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;
import ua.fulla.common.GuestToken;
import ua.fulla.common.SessionAccount;
import ua.fulla.common.SessionAccount.AccountType;
import ua.fulla.products.Sale;
import ua.fulla.products.VariantAvailability;
import ua.fulla.products.VariantOffer;
import ua.fulla.products.VariantService;

/**
 * The cart (ADR-0029). A guest's cart is found by the {@code FULLA_CART} cookie, a buyer's by
 * the session. The first cart call after login merges the guest cart of this browser into the
 * buyer's. Prices and stock are always read fresh from the database.
 */
@Service
public class CartService {

    public static final int MAX_QUANTITY = 99;

    /**
     * One line as the buyer sees it. {@code available}: it goes into the order; otherwise
     * {@code unavailableReason} says why (and {@code stock} how many are left).
     */
    public record CartLine(
            UUID variantId,
            UUID productId,
            String name,
            String brandName,
            String photoUrl,
            /** The brand's product page, exactly as stored (the frontend adds the UTM). */
            String productUrl,
            String size,
            String color,
            int priceUah,
            int quantity,
            int lineTotalUah,
            @JsonInclude(JsonInclude.Include.NON_NULL) Integer stock,
            boolean available,
            @JsonInclude(JsonInclude.Include.NON_NULL) UnavailableReason unavailableReason,
            /** The price before the brand's sale while it is on (products.Sale); left out otherwise. */
            @JsonInclude(JsonInclude.Include.NON_NULL) Integer oldPriceUah,
            @JsonInclude(JsonInclude.Include.NON_NULL) Integer discountPercent) {}

    /** The lines of one brand: each brand ships its own parcel. */
    public record BrandGroup(String brandName, List<CartLine> items, int subtotalUah) {}

    /**
     * @param totalUah         the available lines only
     * @param itemCount        the items of the available lines only
     * @param readyForCheckout at least one available line: the order is made of the available
     *                         lines, the others stay in the cart
     */
    public record CartView(List<BrandGroup> groups, int totalUah, int itemCount, boolean readyForCheckout) {

        static final CartView EMPTY = new CartView(List.of(), 0, 0, false);
    }

    /** The cart an order is made from. */
    public record CheckoutCart(UUID cartId, Map<UUID, Integer> quantities) {}

    private final CartRepository repository;
    private final VariantService variants;
    private final GuestToken guestToken;

    CartService(CartRepository repository, VariantService variants, GuestToken guestToken) {
        this.repository = repository;
        this.variants = variants;
        this.guestToken = guestToken;
    }

    @Transactional
    public CartView view(SessionAccount account, HttpServletRequest request, HttpServletResponse response) {
        return cartId(account, request, response, false).map(this::render).orElse(CartView.EMPTY);
    }

    @Transactional
    CartView add(SessionAccount account, HttpServletRequest request, HttpServletResponse response,
            UUID variantId, int quantity) {
        checkQuantity(quantity);
        VariantOffer offer = purchasableOffer(variantId);
        UUID cartId = cartId(account, request, response, true).orElseThrow();
        int total = repository.quantity(cartId, variantId).orElse(0) + quantity;
        checkQuantity(total);
        checkStock(offer, total);
        repository.upsert(cartId, variantId, total);
        return render(cartId);
    }

    @Transactional
    CartView setQuantity(SessionAccount account, HttpServletRequest request, HttpServletResponse response,
            UUID variantId, int quantity) {
        checkQuantity(quantity);
        UUID cartId = cartId(account, request, response, false)
            .filter(id -> repository.quantity(id, variantId).isPresent())
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Not in the cart"));
        checkStock(purchasableOffer(variantId), quantity);
        repository.upsert(cartId, variantId, quantity);
        return render(cartId);
    }

    /** Idempotent: removing a line that is not there is fine. */
    @Transactional
    CartView remove(SessionAccount account, HttpServletRequest request, HttpServletResponse response,
            UUID variantId) {
        Optional<UUID> cartId = cartId(account, request, response, false);
        cartId.ifPresent(id -> repository.remove(id, List.of(variantId)));
        return cartId.map(this::render).orElse(CartView.EMPTY);
    }

    /** For the order: the cart of this buyer or browser (no cart → empty). */
    @Transactional
    public Optional<CheckoutCart> checkoutCart(SessionAccount account, HttpServletRequest request,
            HttpServletResponse response) {
        return cartId(account, request, response, false).map(id -> {
            Map<UUID, Integer> quantities = new LinkedHashMap<>();
            for (CartRepository.Line line : repository.lines(id)) {
                quantities.put(line.variantId(), line.quantity());
            }
            return new CheckoutCart(id, quantities);
        });
    }

    /** The ordered lines leave the cart, in the order's transaction. */
    public void removeLines(UUID cartId, Collection<UUID> variantIds) {
        repository.remove(cartId, variantIds);
    }

    /**
     * The cart of this request. A buyer's cart takes over the guest cart of the browser (once:
     * the guest cart is removed). {@code create}: make one if there is none (and the cookie).
     */
    private Optional<UUID> cartId(SessionAccount account, HttpServletRequest request,
            HttpServletResponse response, boolean create) {
        Optional<UUID> guest = guestToken.read(request);
        if (account != null && account.accountType() == AccountType.BUYER) {
            Optional<UUID> buyerCart = repository.findByBuyer(account.accountId());
            Optional<UUID> guestCart = guest.flatMap(repository::findByGuest);
            if (guestCart.isPresent()) {
                UUID target = buyerCart.orElseGet(() -> repository.createForBuyer(account.accountId()));
                repository.mergeInto(guestCart.get(), target);
                return Optional.of(target);
            }
            if (buyerCart.isPresent() || !create) {
                return buyerCart;
            }
            return Optional.of(repository.createForBuyer(account.accountId()));
        }
        Optional<UUID> guestCart = guest.flatMap(repository::findByGuest);
        if (guestCart.isPresent() || !create) {
            return guestCart;
        }
        return Optional.of(repository.createForGuest(guestToken.getOrCreate(request, response)));
    }

    private CartView render(UUID cartId) {
        List<CartRepository.Line> lines = repository.lines(cartId);
        List<UUID> ids = lines.stream().map(CartRepository.Line::variantId).toList();
        Map<UUID, VariantOffer> offers = variants.offers(ids);
        Map<UUID, VariantAvailability> facts = variants.availability(ids);
        Map<String, List<CartLine>> byBrand = new LinkedHashMap<>();
        int total = 0;
        int count = 0;
        boolean anyAvailable = false;
        for (CartRepository.Line line : lines) {
            VariantOffer offer = offers.get(line.variantId());
            VariantAvailability fact = facts.get(line.variantId());
            if (offer == null || fact == null) {
                continue;
            }
            UnavailableReason reason = UnavailableReason.of(offer, fact, line.quantity());
            int lineTotal = offer.priceUah() * line.quantity();
            if (reason == null) {
                total += lineTotal;
                count += line.quantity();
                anyAvailable = true;
            }
            byBrand.computeIfAbsent(offer.brandName(), k -> new ArrayList<>()).add(new CartLine(
                offer.variantId(), offer.productId(), offer.productName(), offer.brandName(), offer.photoUrl(),
                offer.productUrl(), offer.size(), offer.color(), offer.priceUah(), line.quantity(), lineTotal, offer.stock(), reason == null, reason,
                offer.oldPriceUah(),
                offer.oldPriceUah() == null ? null : Sale.percent(offer.oldPriceUah(), offer.priceUah())));
        }
        List<BrandGroup> groups = byBrand.entrySet().stream()
            .map(e -> new BrandGroup(e.getKey(), e.getValue(), e.getValue().stream()
                .filter(CartLine::available).mapToInt(CartLine::lineTotalUah).sum()))
            .toList();
        return new CartView(groups, total, count, anyAvailable);
    }

    private VariantOffer purchasableOffer(UUID variantId) {
        if (variantId == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.SIZE_REQUIRED, "Choose a size",
                Map.of("variantId", ErrorCode.SIZE_REQUIRED));
        }
        VariantOffer offer = variants.offers(List.of(variantId)).get(variantId);
        if (offer == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Unknown variant");
        }
        if (!offer.buyable()) {
            throw new ApiException(HttpStatus.CONFLICT, offer.unavailableReason(),
                offer.purchasable() ? "The brand has not set up payments yet" : "This product can't be bought on FULLA");
        }
        return offer;
    }

    private static void checkStock(VariantOffer offer, int quantity) {
        if (!offer.hasStockFor(quantity)) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.OUT_OF_STOCK,
                "Only " + offer.stock() + " left", Map.of("quantity", ErrorCode.OUT_OF_STOCK));
        }
    }

    private static void checkQuantity(int quantity) {
        if (quantity < 1 || quantity > MAX_QUANTITY) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.QUANTITY_INVALID,
                "quantity must be 1 to " + MAX_QUANTITY, Map.of("quantity", ErrorCode.QUANTITY_INVALID));
        }
    }
}
