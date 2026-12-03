import type { CartLine, ProductVariant } from "../../api/types";
import { cartTexts as t } from "../messages.uk";

/** The backend's variant of a card without sizes (VariantService.ONE_SIZE). */
export const ONE_SIZE_VARIANT = "ONE SIZE";

/** «M», or «Єдиний розмір» for a card without sizes. */
export function sizeName(size: string): string {
  return size === ONE_SIZE_VARIANT ? t.oneSize : size;
}

/** The small line under a size chip: «під замовлення», «залишилось 2», «немає», or nothing. */
export function stockNote(variant: ProductVariant): string | null {
  if (!variant.available) return t.soldOut;
  if (variant.stock === undefined) return t.onOrder;
  if (variant.stock <= 3) return t.left(variant.stock);
  return null;
}

/**
 * The size «В кошик» adds: the only one of a one-size card, else the buyer's choice if it can
 * still be bought.
 */
export function chosenVariant(
  variants: readonly ProductVariant[],
  chosenId: string | null,
): ProductVariant | null {
  const available = variants.filter((v) => v.available);
  if (variants.length === 1) return available[0] ?? null;
  return available.find((v) => v.id === chosenId) ?? null;
}

/** The most a line may hold: the known stock (≤ 99), or 99 «під замовлення». */
export function maxQuantity(line: Pick<CartLine, "stock">): number {
  return Math.min(line.stock ?? 99, 99);
}
