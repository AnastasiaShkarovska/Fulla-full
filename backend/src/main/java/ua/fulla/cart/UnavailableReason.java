package ua.fulla.cart;

import ua.fulla.products.VariantAvailability;
import ua.fulla.products.VariantOffer;

/**
 * Why a cart line can't be ordered now (GET /api/cart {@code unavailableReason}). Decided from
 * the data the catalogue already keeps; the first that applies wins, in this order.
 */
public enum UnavailableReason {
    /** The card is not Published any more, or it is gone from the brand's site. */
    WITHDRAWN,
    /** The brand takes no orders now: no consent, or no way to be paid (ADR-0033). */
    BRAND_UNAVAILABLE,
    /** No size of the card is in stock. */
    OUT_OF_STOCK,
    /** Nothing in this colour is in stock (other colours are). */
    COLOR_OUT_OF_STOCK,
    /** This size is sold out or no longer offered (other sizes are). */
    SIZE_OUT_OF_STOCK,
    /** Fewer left than the line's quantity ({@code stock} says how many). */
    NOT_ENOUGH_QUANTITY;

    /** The reason for {@code quantity} of the offer, or null when the line can be ordered. */
    static UnavailableReason of(VariantOffer offer, VariantAvailability facts, int quantity) {
        if (!facts.listed()) {
            return WITHDRAWN;
        }
        if (!facts.brandAccepts() || !offer.payment().any()) {
            return BRAND_UNAVAILABLE;
        }
        boolean soldOut = !facts.variantActive() || (offer.stock() != null && offer.stock() <= 0);
        if (soldOut) {
            if (!facts.productInStock()) {
                return OUT_OF_STOCK;
            }
            boolean colored = offer.color() != null && !offer.color().isBlank();
            return colored && !facts.colorInStock() ? COLOR_OUT_OF_STOCK : SIZE_OUT_OF_STOCK;
        }
        return offer.hasStockFor(quantity) ? null : NOT_ENOUGH_QUANTITY;
    }
}
