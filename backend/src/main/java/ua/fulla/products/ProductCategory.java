package ua.fulla.products;

import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;

/**
 * The fixed list of clothing categories (ADR-0019, data-model.md §2.3), in display order. The
 * key is stored in {@code products.category} (CHECK) and sent in JSON as is; the frontend has
 * the same list with the Ukrainian names (shared/categories.ts). A new category = a new ADR
 * note, a migration that widens the CHECK, this enum and the frontend list in one PR.
 */
public enum ProductCategory {
    TOPS("tops"),
    SHIRTS("shirts"),
    KNITWEAR("knitwear"),
    DRESSES("dresses"),
    SKIRTS("skirts"),
    TROUSERS("trousers"),
    SHORTS("shorts"),
    JACKETS("jackets"),
    OUTERWEAR("outerwear"),
    SUITS("suits"),
    JUMPSUITS("jumpsuits"),
    HOME("home"),
    OTHER("other");

    /** Every key, for {@code @Pattern} on request records; ProductCategoryTest keeps it in sync. */
    public static final String KEY_REGEX =
        "tops|shirts|knitwear|dresses|skirts|trousers|shorts|jackets|outerwear|suits|jumpsuits|home|other";

    private final String key;

    ProductCategory(String key) {
        this.key = key;
    }

    @JsonValue
    public String key() {
        return key;
    }

    public static Optional<ProductCategory> fromKey(String key) {
        return Arrays.stream(values()).filter(c -> c.key.equals(key)).findFirst();
    }

    /** Reads the DB column; an unknown value can't exist because of the CHECK. */
    static ProductCategory fromColumn(String key) {
        return fromKey(key).orElseThrow(() -> new IllegalStateException("Unknown category " + key));
    }

    public static List<String> keys() {
        return Arrays.stream(values()).map(ProductCategory::key).toList();
    }
}
