package ua.fulla.products;

import java.util.UUID;

/**
 * Why a variant in a cart may not be orderable, read fresh with the offer (cart.CartService):
 * the facts the cart turns into its {@code unavailableReason}. Only data the catalogue already
 * keeps (status, missing_since, the brand's consent, the variants' active flag and stock).
 *
 * @param variantActive  the size is still offered (a removed or sold-out size becomes inactive)
 * @param listed         the card is Published and still on the brand's site
 * @param brandAccepts   the card is sold by a brand that gave its consent (or the dev demo import)
 * @param colorInStock   some active variant of the same colour has stock (or an unknown stock)
 * @param productInStock some active variant of the card has stock (or an unknown stock)
 */
public record VariantAvailability(
        UUID variantId,
        boolean variantActive,
        boolean listed,
        boolean brandAccepts,
        boolean colorInStock,
        boolean productInStock) {}
