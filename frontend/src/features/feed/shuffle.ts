/**
 * The order of the swipe feed. GET /api/feed always returns the same order, so every visit
 * would start with the same card; the client shuffles the cards once when they arrive.
 * Brands stay mixed: cards are shuffled inside each brand, the brands are shuffled, and then
 * the cards are dealt one per brand, round by round.
 */
import { brandKey } from "../catalog/catalog";

/** A number in [0, 1), like Math.random; tests pass a seeded one. */
export type RandomSource = () => number;

/** Fisher–Yates: a new array with the same items in random order. */
export function shuffle<T>(items: readonly T[], random: RandomSource): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const item = result[i] as T;
    result[i] = result[j] as T;
    result[j] = item;
  }
  return result;
}

/**
 * Shuffles the cards and the brands, then deals one card per brand per round. Brands are
 * grouped by `brandKey`, like the filters, so «MINT» and «Mint» are one brand.
 */
export function shuffleByBrand<T extends { brandName: string }>(
  items: readonly T[],
  random: RandomSource,
): T[] {
  const byBrand = new Map<string, T[]>();
  for (const item of items) {
    const key = brandKey(item.brandName);
    const group = byBrand.get(key);
    if (group) group.push(item);
    else byBrand.set(key, [item]);
  }
  const groups = shuffle(
    [...byBrand.values()].map((group) => shuffle(group, random)),
    random,
  );
  const result: T[] = [];
  for (let round = 0; result.length < items.length; round++) {
    for (const group of groups) {
      const item = group[round];
      if (item !== undefined) result.push(item);
    }
  }
  return result;
}

/**
 * The feed in the order this page view already uses: cards seen before keep their place
 * (with their fresh data), cards that are new in a refetch go after them, shuffled. So a
 * refetch never makes the card under the top one jump. No previous order → a full shuffle.
 */
export function arrangeFeed<T extends { id: string; brandName: string }>(
  previous: readonly { id: string }[],
  items: readonly T[],
  random: RandomSource,
): T[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const kept: T[] = [];
  for (const { id } of previous) {
    const item = byId.get(id);
    if (item !== undefined) {
      kept.push(item);
      byId.delete(id);
    }
  }
  const added = items.filter((item) => byId.has(item.id));
  return [...kept, ...shuffleByBrand(added, random)];
}
