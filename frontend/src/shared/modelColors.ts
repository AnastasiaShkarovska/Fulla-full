import type { FeedCard, ModelColor } from "../api/types";

/**
 * Colour switching on the open card (api.md §2.2 `modelColors`): the cards of one model in
 * different colours. Pure helpers; the card renders the circles (ProductCard/parts.tsx
 * ColorList), the swipe feed and the product modal keep which colour is shown.
 */

/** The colours of the card's model, or [] when the card is no colour of a model. */
export function modelColorsOf(card: FeedCard): readonly ModelColor[] {
  return card.modelKey !== undefined ? (card.modelColors ?? []) : [];
}

/**
 * The card of a colour of `base`'s model: `base` itself, the colour's card from the feed, or —
 * for a colour whose card is not in the feed (it can't be ordered now) — `base` with that
 * colour's own name, price, photo, link and sizes. Null when there is nothing right to show:
 * an unknown ID, a colour without a card of its own, or one whose card is not loaded yet.
 */
export function cardOfColor(
  base: FeedCard,
  productId: string,
  feed: readonly FeedCard[] | undefined,
): FeedCard | null {
  if (productId === base.id) return base;
  const color = modelColorsOf(base).find((c) => c.productId === productId);
  if (color === undefined || color.photoUrl === null) return null;
  const card = feed?.find((c) => c.id === productId);
  if (card !== undefined) return card;
  if (color.name === undefined || color.priceUah === undefined) return null;
  return {
    ...base,
    id: productId,
    name: color.name,
    priceUah: color.priceUah,
    photoUrl: color.photoUrl,
    productUrl: color.productUrl ?? base.productUrl,
    sizes: color.sizes ?? [],
    // Its own colour first, then the model's colours that have no card (as on every colour).
    colors: [
      { name: color.label, hex: color.hex },
      ...(base.colors ?? []).slice(1),
    ],
    publishedAt: undefined,
  };
}

/** Whether the circle of a colour is a button: it has a card (and so a photo) of its own. */
export function isSelectableColor(
  color: ModelColor,
): color is ModelColor & { productId: string } {
  return color.productId !== null && color.photoUrl !== null;
}

/**
 * One card per model, the first of each in the list's order; cards that are no colour of a
 * model all stay. The catalogue grid and the swipe queue: the other colours are one click
 * away on the open card.
 */
export function oneCardPerModel<T extends { modelKey?: string }>(
  cards: readonly T[],
): T[] {
  const seen = new Set<string>();
  return cards.filter((card) => {
    if (card.modelKey === undefined) return true;
    if (seen.has(card.modelKey)) return false;
    seen.add(card.modelKey);
    return true;
  });
}

/**
 * The model of a card the ID names, when one of `cards` is a colour of it: for ?product=<id> of
 * a colour the page's list doesn't hold (the list shows one card per model, or the colour
 * can't be ordered now), the card of the list that has that colour — its colour switch then
 * shows the right one.
 */
export function cardWithColor(
  cards: readonly FeedCard[],
  productId: string,
): FeedCard | null {
  return (
    cards.find((card) =>
      modelColorsOf(card).some((color) => color.productId === productId),
    ) ?? null
  );
}
