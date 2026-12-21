package ua.fulla.products;

import java.util.UUID;
import ua.fulla.common.ErrorCode;
import ua.fulla.payments.PaymentCapability;

/**
 * What the cart and the order need to know about one variant, read fresh from the database
 * every time: the price is never taken from the client (ADR-0029).
 *
 * @param brandId     the brand account that sells it; null for a demo-import card (never purchasable)
 * @param photoUrl    what an {@code <img>} loads: the uploaded image or the brand's https:// URL
 * @param priceUah    the price to pay now (the brand's sale price while its sale is on, products.Sale)
 * @param oldPriceUah the price before the brand's sale while it is on; null otherwise
 * @param purchasable Published, sold by a brand account, still on its site, and the variant is active
 * @param payment     how the brand can be paid (ADR-0033); a card is bought only if it can be paid somehow
 * @param tailoring   the «Під мірки» line of the card (its price includes the surcharge); null for a size
 */
public record VariantOffer(
        UUID variantId,
        UUID productId,
        UUID brandId,
        String brandName,
        String productName,
        int priceUah,
        String photoUrl,
        String productUrl,
        String size,
        String color,
        String sku,
        Integer stock,
        boolean purchasable,
        Integer oldPriceUah,
        PaymentCapability payment,
        Tailoring tailoring) {

    /**
     * «Пошиття під мірки»: what the brand asks and how long it sews, read with the offer.
     *
     * @param required the measurement keys the buyer must give (common.Measurements)
     */
    public record Tailoring(int surchargeUah, Integer leadTimeMinDays, Integer leadTimeMaxDays,
            java.util.List<String> required) {}

    /** Is this the «Під мірки» line. */
    public boolean tailored() {
        return tailoring != null;
    }

    public VariantOffer(UUID variantId, UUID productId, UUID brandId, String brandName, String productName,
            int priceUah, String photoUrl, String productUrl, String size, String color, String sku, Integer stock,
            boolean purchasable) {
        this(variantId, productId, brandId, brandName, productName, priceUah, photoUrl, productUrl, size, color,
            sku, stock, purchasable, null, PaymentCapability.NONE, null);
    }

    /** The same offer with the brand's payment capability (VariantService.offers). */
    VariantOffer withPayment(PaymentCapability capability) {
        return new VariantOffer(variantId, productId, brandId, brandName, productName, priceUah, photoUrl,
            productUrl, size, color, sku, stock, purchasable, oldPriceUah, capability, tailoring);
    }

    /** Can it go to the cart and into an order: purchasable and the brand takes some payment. */
    public boolean buyable() {
        return purchasable && payment.any();
    }

    /**
     * Why it can't be bought now: {@code PRODUCT_UNAVAILABLE} (not on FULLA any more) or
     * {@code PAYMENT_NOT_CONFIGURED} (the brand has not set up payments); null when it can.
     */
    public ErrorCode unavailableReason() {
        return !purchasable ? ErrorCode.PRODUCT_UNAVAILABLE
            : !payment.any() ? ErrorCode.PAYMENT_NOT_CONFIGURED
            : null;
    }

    /** Is there room for {@code quantity} items (an unknown stock always has room). */
    public boolean hasStockFor(int quantity) {
        return stock == null || stock >= quantity;
    }
}
