package ua.fulla.tryon;

import java.util.Optional;

/**
 * What part of the body a product is worn on, for the virtual try-on (ADR-0030). Taken from the
 * card's FULLA category (ADR-0019, {@code products.category}); models need it to know what to
 * replace: an upper-body model given a dress puts on only its top and invents a skirt.
 */
public enum GarmentType {
    /** Tops, shirts, knitwear (sweaters, hoodies), jackets, outerwear. */
    UPPER,
    /** Trousers (and jeans), skirts, shorts. */
    LOWER,
    /** One-piece: dresses, jumpsuits. */
    FULL;

    /**
     * The type of a FULLA category; empty for the ones no model handles: suits (two pieces),
     * homewear and other (unknown, may not be clothing at all).
     */
    public static Optional<GarmentType> ofCategory(String category) {
        if (category == null) {
            return Optional.empty();
        }
        return switch (category) {
            case "tops", "shirts", "knitwear", "jackets", "outerwear" -> Optional.of(UPPER);
            case "trousers", "skirts", "shorts" -> Optional.of(LOWER);
            case "dresses", "jumpsuits" -> Optional.of(FULL);
            default -> Optional.empty();
        };
    }
}
