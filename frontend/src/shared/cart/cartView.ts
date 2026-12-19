import type { CartLine, ProductVariant } from "../../api/types";
import { cartTexts as t } from "../messages";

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

/**
 * The small note under the quantity once the line holds all there is: «Залишилось N шт.» for a
 * stock of 5 or less, else «Більше немає в наявності». Null below the limit or when the stock
 * is unknown («під замовлення»: no limit to show).
 */
export function stockLimitNote(
  line: Pick<CartLine, "stock" | "quantity">,
): string | null {
  if (line.stock === undefined || line.quantity < maxQuantity(line)) {
    return null;
  }
  return line.stock <= 5 ? t.leftPieces(line.stock) : t.noMoreInStock;
}

/** The pill of a line that can't be ordered: «Розміру L немає в наявності»; null when it can. */
export function unavailableText(
  line: Pick<
    CartLine,
    "available" | "unavailableReason" | "size" | "color" | "stock"
  >,
): string | null {
  if (line.available || line.unavailableReason === undefined) return null;
  return t.unavailable[line.unavailableReason]({
    ...line,
    size: sizeName(line.size),
  });
}

/**
 * What an unavailable line offers under its pill (✕ «Прибрати» is always there):
 * «Обрати інший розмір» when only its size or colour is gone, «Зменшити до N» when fewer are
 * left, «У вподобане» always.
 */
export function unavailableActions(
  line: Pick<CartLine, "available" | "unavailableReason" | "stock">,
): { otherSize: boolean; reduceTo: number | null } {
  if (line.available) return { otherSize: false, reduceTo: null };
  const reason = line.unavailableReason;
  return {
    otherSize:
      reason === "SIZE_OUT_OF_STOCK" || reason === "COLOR_OUT_OF_STOCK",
    reduceTo:
      reason === "NOT_ENOUGH_QUANTITY" &&
      line.stock !== undefined &&
      line.stock > 0
        ? line.stock
        : null,
  };
}

/** The cart as the order will be: only the available lines, brands without any left out. */
export function availableGroups<G extends { items: readonly CartLine[] }>(
  groups: readonly G[],
): G[] {
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((line) => line.available),
    }))
    .filter((group) => group.items.length > 0);
}

/** How many lines can't be ordered now. */
export function unavailableCount(
  groups: readonly { items: readonly CartLine[] }[],
): number {
  return groups.reduce(
    (sum, group) => sum + group.items.filter((line) => !line.available).length,
    0,
  );
}
