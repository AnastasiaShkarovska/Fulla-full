package ua.fulla.products;

import java.util.List;
import java.util.UUID;

/**
 * A Published imported card whose sizes' stock the demo import reads from its product page
 * (ADR-0014, addendum 2026-12-02 (3)): never checked first, then the oldest check.
 */
public record StockCandidate(UUID id, String productUrl, List<ProductSize> sizes) {

    public StockCandidate {
        sizes = List.copyOf(sizes);
    }
}
