package ua.fulla.products;

import java.util.List;

/**
 * «Пошиття під мірки» of one card, as the brand set it in the cabinet.
 *
 * @param enabled              «Можна пошити під мірки покупця»
 * @param surchargeUah         added to the card's price for a line «під мірки» (0 = none)
 * @param leadTimeMinDays      sewing takes from …
 * @param leadTimeMaxDays      … to this many days; both null while never set
 * @param requiredMeasurements keys of common.Measurements, in its order
 */
public record TailoringSettings(
        boolean enabled,
        int surchargeUah,
        Integer leadTimeMinDays,
        Integer leadTimeMaxDays,
        List<String> requiredMeasurements) {

    /** A card that was never set up. */
    static final TailoringSettings OFF = new TailoringSettings(false, 0, null, null, List.of());
}
