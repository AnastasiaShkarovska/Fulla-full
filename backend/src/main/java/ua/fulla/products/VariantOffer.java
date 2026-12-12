package ua.fulla.products;

import java.util.UUID;

/**
 * What the cart and the order need to know about one variant, read fresh from the database
 * every time: the price is never taken from the client (ADR-0029).
 *
 * @param brandId     the brand account that sells it; null for a demo-import card (never purchasable)
 * @param photoUrl    what an {@code <img>} loads: the uploaded image or the brand's https:// URL
 * @param priceUah    the price to pay now (the brand's sale price while its sale is on, products.Sale)
 * @param oldPriceUah the price before the brand's sale while it is on; null otherwise
 * @param purchasable Published, sold by a brand account, still on its site, and the variant is active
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
        Integer oldPriceUah) {

    public VariantOffer(UUID variantId, UUID productId, UUID brandId, String brandName, String productName,
            int priceUah, String photoUrl, String productUrl, String size, String color, String sku, Integer stock,
            boolean purchasable) {
        this(variantId, productId, brandId, brandName, productName, priceUah, photoUrl, productUrl, size, color,
            sku, stock, purchasable, null);
    }

    /** Is there room for {@code quantity} items (an unknown stock always has room). */
    public boolean hasStockFor(int quantity) {
        return stock == null || stock >= quantity;
    }
}
