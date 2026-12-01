package ua.fulla.products;

import java.util.List;

/**
 * An imported card as buyers see it now, for the dev size check (ADR-0014): its name, the brand
 * page and the stored sizes in stored order (empty when the card has none).
 */
public record ImportedSample(String name, String productUrl, List<ProductSize> sizes) {

    public ImportedSample {
        sizes = sizes == null ? List.of() : List.copyOf(sizes);
    }
}
