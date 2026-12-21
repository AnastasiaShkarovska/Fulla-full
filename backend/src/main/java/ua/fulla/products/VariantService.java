package ua.fulla.products;

import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ua.fulla.common.ApiException;
import ua.fulla.common.CheckoutProperties;
import ua.fulla.common.ErrorCode;
import ua.fulla.common.Measurements;
import ua.fulla.payments.BrandPaymentSettingsService;
import ua.fulla.payments.PaymentCapability;

/**
 * Sizes and stock of a card (ADR-0029). The only code that changes {@code product_variants}.
 * The cart and the orders use it through {@link #offers}, {@link #take} and {@link #giveBack}.
 */
@Service
public class VariantService {

    /** The variant of a card without sizes (shown as «Єдиний розмір»). */
    public static final String ONE_SIZE = "ONE SIZE";
    public static final int MAX_VARIANTS = 50;
    /** The size label of a card's «Під мірки» line (stored on the order item, shown to the brand). */
    public static final String TAILOR_SIZE = "Під мірки";
    /** The largest surcharge and the longest sewing time a brand may set. */
    static final int MAX_SURCHARGE_UAH = 1_000_000;
    static final int MAX_LEAD_DAYS = 365;

    /** One line of the brand's «Залишки» form. */
    public record VariantInput(String size, String color, String sku, Integer stock) {}

    private final VariantRepository repository;
    /** {@code fulla.checkout.demo-import-purchasable}: dev demo only, false elsewhere. */
    private final boolean demoImport;
    private final BrandPaymentSettingsService payments;

    VariantService(VariantRepository repository, CheckoutProperties checkout, BrandPaymentSettingsService payments) {
        this.repository = repository;
        this.demoImport = checkout.demoImportPurchasable();
        this.payments = payments;
    }

    /** The active sizes of a Published card for buyers, and whether it can be bought on FULLA. */
    @Transactional
    public PublicVariants publicVariants(UUID productId) {
        if (!repository.isPublished(productId)) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Unknown or unpublished product");
        }
        // An imported card of the dev demo gets its variants from its sizes (managed_by 'sizes',
        // stock unknown), like a brand's imported card.
        boolean purchasable = repository.isPurchasableProduct(productId, demoImport);
        if (purchasable) {
            syncFromSizes(productId);
        }
        List<ProductVariant> variants = purchasable
            ? repository.list(productId).stream().filter(ProductVariant::active).toList()
            : List.of();
        boolean paymentReady = purchasable
            && payments.capability(repository.brandOf(productId).orElse(null)).any();
        PublicTailoring tailoring = null;
        TailoringSettings settings = repository.tailoring(productId).orElse(TailoringSettings.OFF);
        if (purchasable && settings.enabled()) {
            tailoring = new PublicTailoring(repository.tailorVariant(productId, true), settings.surchargeUah(),
                settings.leadTimeMinDays(), settings.leadTimeMaxDays(), settings.requiredMeasurements());
        }
        return new PublicVariants(productId, purchasable, variants, paymentReady, tailoring);
    }

    /** «Під мої мірки» on the card: the line to add, the surcharge, the sewing days, what to ask. */
    public record PublicTailoring(UUID variantId, int surchargeUah, Integer leadTimeMinDays,
            Integer leadTimeMaxDays, List<String> requiredMeasurements) {}

    /** The cabinet's «Пошиття під мірки»: the brand's own card only (another brand's → 404). */
    @Transactional(readOnly = true)
    TailoringSettings brandTailoring(UUID brandId, UUID productId) {
        requireOwn(brandId, productId);
        return repository.tailoring(productId).orElse(TailoringSettings.OFF);
    }

    /**
     * Saves «Пошиття під мірки» (also on a Published card, like the stock). On: the sewing days
     * and at least one measurement are required. The card's «Під мірки» line follows: active
     * while on, so a cart line of it becomes unavailable once the brand turns it off.
     */
    @Transactional
    TailoringSettings saveTailoring(UUID brandId, UUID productId, TailoringSettings input) {
        requireOwn(brandId, productId);
        TailoringSettings clean = validateTailoring(input);
        repository.saveTailoring(productId, clean);
        repository.tailorVariant(productId, clean.enabled());
        return clean;
    }

    static TailoringSettings validateTailoring(TailoringSettings in) {
        Map<String, ErrorCode> errors = new java.util.LinkedHashMap<>();
        if (in.surchargeUah() < 0 || in.surchargeUah() > MAX_SURCHARGE_UAH) {
            errors.put("surchargeUah", ErrorCode.TAILORING_INVALID);
        }
        Integer min = in.leadTimeMinDays();
        Integer max = in.leadTimeMaxDays();
        boolean daysGiven = min != null || max != null;
        if ((in.enabled() || daysGiven)
                && (min == null || min < 1 || min > MAX_LEAD_DAYS)) {
            errors.put("leadTimeMinDays", ErrorCode.TAILORING_INVALID);
        }
        if ((in.enabled() || daysGiven)
                && (max == null || max < 1 || max > MAX_LEAD_DAYS || (min != null && max < min))) {
            errors.put("leadTimeMaxDays", ErrorCode.TAILORING_INVALID);
        }
        List<String> keys = in.requiredMeasurements() == null ? List.of() : in.requiredMeasurements();
        if (keys.stream().anyMatch(k -> !Measurements.isKey(k)) || (in.enabled() && keys.isEmpty())) {
            errors.put("requiredMeasurements", ErrorCode.TAILORING_INVALID);
        }
        if (!errors.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.TAILORING_INVALID,
                "Tailoring settings are not valid", errors);
        }
        return new TailoringSettings(in.enabled(), in.surchargeUah(), min, max,
            Measurements.ordered(new java.util.HashSet<>(keys)));
    }

    /** Can the card be bought on FULLA (not «лише на сайті бренду»)? */
    @Transactional(readOnly = true)
    public boolean purchasable(UUID productId) {
        return repository.isPurchasableProduct(productId, demoImport);
    }

    /**
     * @param paymentReady the brand takes some payment (ADR-0033); false = «В кошик» stays disabled
     *                     with «Бренд ще не налаштував оплату»
     */
    public record PublicVariants(UUID productId, boolean purchasable, List<ProductVariant> variants,
            boolean paymentReady, PublicTailoring tailoring) {}

    /** The cabinet list: the brand's own card only (another brand's → 404, INV-07). */
    @Transactional
    List<ProductVariant> brandVariants(UUID brandId, UUID productId) {
        requireOwn(brandId, productId);
        syncFromSizes(productId);
        return repository.list(productId).stream().filter(ProductVariant::active).toList();
    }

    /**
     * Replaces the card's sizes with the brand's list: a known size keeps its ID (orders point
     * at it), a new one is added, a missing one becomes inactive. From now on the import no
     * longer changes the card's sizes for checkout.
     */
    @Transactional
    List<ProductVariant> replaceByBrand(UUID brandId, UUID productId, List<VariantInput> inputs) {
        requireOwn(brandId, productId);
        List<VariantInput> clean = validate(inputs);
        syncFromSizes(productId);

        Map<String, ProductVariant> existing = new HashMap<>();
        for (ProductVariant v : repository.list(productId)) {
            existing.put(key(v.size(), v.color()), v);
        }
        repository.clearSkus(productId);
        Set<UUID> kept = new HashSet<>();
        for (int i = 0; i < clean.size(); i++) {
            VariantInput in = clean.get(i);
            ProductVariant old = existing.get(key(in.size(), in.color()));
            if (old != null) {
                repository.updateByBrand(old.id(), in.sku(), in.stock(), true, i);
                kept.add(old.id());
            } else {
                repository.insertByBrand(productId, in.size(), in.color(), in.sku(), in.stock(), i);
            }
        }
        for (ProductVariant old : existing.values()) {
            if (!kept.contains(old.id())) {
                repository.updateByBrand(old.id(), null, old.managedBy().equals("brand") ? old.stock() : null,
                    false, old.position());
            }
        }
        return repository.list(productId).stream().filter(ProductVariant::active).toList();
    }

    /**
     * Fresh data of the given variants (price, stock, can it be bought, how its brand can be paid);
     * unknown IDs are left out.
     */
    public Map<UUID, VariantOffer> offers(Collection<UUID> variantIds) {
        List<VariantOffer> found = repository.offers(variantIds, demoImport);
        Map<UUID, PaymentCapability> capabilities =
            payments.capabilities(found.stream().map(VariantOffer::brandId).distinct().toList());
        Map<UUID, VariantOffer> result = new LinkedHashMap<>();
        for (VariantOffer offer : found) {
            result.put(offer.variantId(),
                offer.withPayment(capabilities.getOrDefault(offer.brandId(), PaymentCapability.NONE)));
        }
        return result;
    }

    /** Why each variant may not be orderable now (the cart's unavailableReason); unknown IDs left out. */
    public Map<UUID, VariantAvailability> availability(Collection<UUID> variantIds) {
        Map<UUID, VariantAvailability> result = new LinkedHashMap<>();
        for (VariantAvailability a : repository.availability(variantIds, demoImport)) {
            result.put(a.variantId(), a);
        }
        return result;
    }

    /** Takes items for an order in one conditional UPDATE; false = not enough left. */
    public boolean take(UUID variantId, int quantity) {
        return repository.take(variantId, quantity);
    }

    /** Gives items back (expired reservation, failed payment, cancelled order). */
    public void giveBack(UUID variantId, int quantity) {
        repository.giveBack(variantId, quantity);
    }

    /**
     * Brings the variants derived from {@code products.sizes} in line with it: a new size is
     * added, a sold-out or removed one becomes inactive, a card without sizes has
     * {@value #ONE_SIZE}. Does nothing once the brand manages the card's sizes itself.
     */
    void syncFromSizes(UUID productId) {
        if (repository.hasBrandVariants(productId)) {
            return;
        }
        Map<String, VariantRepository.SizeEntry> desired = new LinkedHashMap<>();
        for (VariantRepository.SizeEntry entry : repository.sizeEntries(productId)) {
            desired.putIfAbsent(entry.label(), entry);
        }
        if (desired.isEmpty()) {
            desired.put(ONE_SIZE, new VariantRepository.SizeEntry(ONE_SIZE, true));
        }
        Map<String, ProductVariant> existing = new HashMap<>();
        for (ProductVariant v : repository.list(productId)) {
            if (v.color().isEmpty()) {
                existing.put(v.size(), v);
            }
        }
        int position = 0;
        for (VariantRepository.SizeEntry entry : desired.values()) {
            ProductVariant old = existing.remove(entry.label());
            if (old == null) {
                repository.insertFromSizes(productId, entry.label(), entry.available(), position);
            } else if (old.active() != entry.available() || old.position() != position) {
                repository.updateFromSizes(old.id(), entry.available(), position);
            }
            position++;
        }
        for (ProductVariant gone : existing.values()) {
            if (gone.active()) {
                repository.updateFromSizes(gone.id(), false, gone.position());
            }
        }
    }

    private void requireOwn(UUID brandId, UUID productId) {
        if (!repository.isOwnedBy(productId, brandId)) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Unknown product or another brand's");
        }
    }

    /** Trims the fields and checks what Bean Validation can't: duplicates. */
    static List<VariantInput> validate(List<VariantInput> inputs) {
        if (inputs == null || inputs.isEmpty() || inputs.size() > MAX_VARIANTS) {
            throw invalid("Between 1 and " + MAX_VARIANTS + " sizes are required");
        }
        Set<String> sizes = new HashSet<>();
        Set<String> skus = new HashSet<>();
        List<VariantInput> clean = new java.util.ArrayList<>();
        for (VariantInput in : inputs) {
            if (in == null) {
                throw invalid("Empty size line");
            }
            String size = in.size() == null ? "" : in.size().strip();
            String color = in.color() == null ? "" : in.color().strip();
            String sku = in.sku() == null || in.sku().isBlank() ? null : in.sku().strip();
            if (size.isEmpty() || size.length() > 40 || size.equalsIgnoreCase(TAILOR_SIZE)) {
                throw invalid("size must be 1 to 40 characters");
            }
            if (color.length() > 50) {
                throw invalid("color must be at most 50 characters");
            }
            if (sku != null && !sku.matches("[A-Za-z0-9._/-]{1,64}")) {
                throw invalid("sku must be 1 to 64 letters, digits or . _ / -");
            }
            if (in.stock() != null && (in.stock() < 0 || in.stock() > 100_000)) {
                throw invalid("stock must be 0 to 100000 or empty");
            }
            if (!sizes.add(key(size, color))) {
                throw invalid("Size " + size + " is listed twice");
            }
            if (sku != null && !skus.add(sku.toLowerCase(Locale.ROOT))) {
                throw invalid("SKU " + sku + " is listed twice");
            }
            clean.add(new VariantInput(size, color, sku, in.stock()));
        }
        return clean;
    }

    private static String key(String size, String color) {
        return size.toLowerCase(Locale.ROOT) + "\u0000" + color.toLowerCase(Locale.ROOT);
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VARIANTS_INVALID, message);
    }
}
