import type { Cart, CartLine } from "../../api/types";
import { availableGroups } from "../cart/cartView";

/**
 * Checkout and «Пошиття під мірки» (api.md §2.8): pure rules, the tests call them.
 * Only the available lines go into the order, so only they count.
 */

/** A line «під мірки» is in the order: the no-return warning and «Я розумію» are shown. */
export function hasTailored(cart: Pick<Cart, "groups">): boolean {
  return availableGroups(cart.groups).some((group) =>
    group.items.some((line) => line.tailored === true),
  );
}

/**
 * The sewing days a brand's parcel waits for: the longest of its lines «під мірки» (they are
 * sewn side by side); null without any. Added before the parcel's delivery.
 */
export function parcelLeadTime(
  lines: readonly Pick<
    CartLine,
    "tailored" | "available" | "leadTimeMinDays" | "leadTimeMaxDays"
  >[],
): { min: number; max: number } | null {
  let min = 0;
  let max = 0;
  for (const line of lines) {
    if (line.tailored !== true || !line.available) continue;
    if (
      line.leadTimeMinDays === undefined ||
      line.leadTimeMaxDays === undefined
    ) {
      continue;
    }
    min = Math.max(min, line.leadTimeMinDays);
    max = Math.max(max, line.leadTimeMaxDays);
  }
  const result = max > 0 ? { min, max } : null;
  return result;
}
