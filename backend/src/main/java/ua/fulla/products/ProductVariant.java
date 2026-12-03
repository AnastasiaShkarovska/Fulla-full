package ua.fulla.products;

import java.util.UUID;

/**
 * A row of {@code product_variants} (ADR-0029): one size (and colour) of a card with its stock.
 * {@code stock == null} = «під замовлення / уточнюється» (can be bought; the brand confirms).
 */
public record ProductVariant(
        UUID id,
        UUID productId,
        String size,
        String color,
        String sku,
        Integer stock,
        boolean active,
        int position,
        String managedBy) {

    /** Can at least one item be added: active and not known to be sold out. */
    public boolean available() {
        return active && (stock == null || stock > 0);
    }
}
