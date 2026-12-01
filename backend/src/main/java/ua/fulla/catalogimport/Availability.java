package ua.fulla.catalogimport;

import java.util.Locale;
import java.util.Set;

/**
 * One reading of a stock status for every source (ADR-0014, ADR-0017): schema.org
 * {@code availability} ({@code https://schema.org/InStock}, {@code "OutOfStock"}), Google
 * Merchant {@code g:availability} ({@code in_stock}, {@code out of stock}, {@code preorder}) and
 * the like. Case, the schema.org prefix, spaces, {@code _} and {@code -} don't matter.
 * <ul>
 *   <li>can be ordered on the brand's site → available: {@code InStock}, {@code LimitedAvailability},
 *       {@code PreOrder}, {@code PreSale}, {@code BackOrder}, {@code OnlineOnly};</li>
 *   <li>can't be ordered → not available: {@code OutOfStock}, {@code SoldOut},
 *       {@code Discontinued}, {@code InStoreOnly};</li>
 *   <li>no status at all → available (the source says nothing against it); any other text →
 *       not available, so an unknown status never shows a size as orderable.</li>
 * </ul>
 */
final class Availability {

    private static final Set<String> AVAILABLE = Set.of(
        "instock", "limitedavailability", "preorder", "presale", "backorder", "onlineonly");

    private Availability() {}

    static boolean isAvailable(String status) {
        if (status == null || status.isBlank()) {
            return true;
        }
        String value = status.strip();
        value = value.substring(value.lastIndexOf('/') + 1).toLowerCase(Locale.ROOT).replaceAll("[\\s_-]", "");
        return AVAILABLE.contains(value);
    }
}
