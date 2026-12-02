/* ---------- Order of the «Бренди» tiles on the home page (BrandTiles.tsx) ----------
 *
 * Every brand gets a weight from its popularity (clicks30d of GET /api/brands) and a bonus in
 * its first days in FULLA; the tiles are a weighted random shuffle (Efraimidis–Spirakis), so a
 * popular or new brand is near the top more often, but every brand can be first. One place in
 * the first row is kept for discovery: a brand from the lower half by weight.
 *
 * Everything here is pure: the random numbers come from a seeded generator, the seed is kept
 * per visit (brandOrderSeed), so the tiles don't jump when the buyer comes back with «Назад».
 */

import type { BrandSummary } from "../../api/types";

/**
 * How much popularity counts: weight += ln(1 + clicks30d) × K_POP. ln flattens it, so a brand
 * with 1 000 clicks is not a thousand times as likely to be first as one with a single click
 * (0 clicks → +0, 10 → +3.6, 100 → +6.9, 1 000 → +10.4).
 */
export const K_POP = 1.5;

/**
 * The newcomer bonus on its first day: K_NEW × (1 − days / NEW_BRAND_DAYS), falling to 0
 * over NEW_BRAND_DAYS days. With 4 a brand registered today weighs 5 — about as much as a brand
 * with ~13 clicks in 30 days.
 */
export const K_NEW = 4;

/** How long a brand counts as new, in days. */
export const NEW_BRAND_DAYS = 7;

/**
 * Tiles of the first row that keep a place for discovery. 3 = the phone row (the narrowest
 * grid, brandGrid.ts), so the place is in the first row on every screen width.
 */
export const FIRST_ROW = 3;

/** Every brand weighs at least this much: none is ever hidden at the bottom for good. */
const BASE_WEIGHT = 1;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface BrandStats {
  clicks30d: number;
  /** ISO-8601; null or unparsable → no newcomer bonus. */
  firstSeenAt: string | null;
}

/** Stats per brand key from GET /api/brands (missing fields = 0 clicks, not new). */
export function brandStatsByKey(
  brands: readonly BrandSummary[],
): ReadonlyMap<string, BrandStats> {
  return new Map(
    brands.map((brand) => [
      brand.key,
      {
        clicks30d: brand.clicks30d ?? 0,
        firstSeenAt: brand.firstSeenAt ?? null,
      },
    ]),
  );
}

/** weight = 1 + ln(1 + clicks30d) × K_POP + newcomer bonus. A brand without stats weighs 1. */
export function brandWeight(
  stats: BrandStats | undefined,
  now: number,
): number {
  if (stats === undefined) return BASE_WEIGHT;
  const clicks = Math.max(0, stats.clicks30d);
  return BASE_WEIGHT + Math.log1p(clicks) * K_POP + newcomerBonus(stats, now);
}

function newcomerBonus(stats: BrandStats, now: number): number {
  if (stats.firstSeenAt === null) return 0;
  const since = Date.parse(stats.firstSeenAt);
  if (Number.isNaN(since)) return 0;
  // A clock a little behind the server's must not give more than the full bonus.
  const days = Math.max(0, (now - since) / DAY_MS);
  return days < NEW_BRAND_DAYS ? K_NEW * (1 - days / NEW_BRAND_DAYS) : 0;
}

/** mulberry32: a small, fast seeded generator of numbers in [0, 1). Same seed → same numbers. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The tiles in their order for this visit. Each brand gets the key random^(1/weight)
 * (Efraimidis–Spirakis), the tiles go by key, largest first — a weighted shuffle without
 * repeats. Then the discovery place: when there are more brands than FIRST_ROW and none of the
 * first FIRST_ROW is from the lower half by weight, a random brand of the lower half moves to a
 * random place of the first row (the others move one place down). Nothing is added or lost.
 */
export function orderBrands<T extends { key: string }>(
  options: readonly T[],
  stats: ReadonlyMap<string, BrandStats>,
  seed: number,
  now: number,
  firstRow: number = FIRST_ROW,
): T[] {
  const random = seededRandom(seed);
  const weighted = options.map((option) => {
    const weight = brandWeight(stats.get(option.key), now);
    // ln(u) / w orders like u^(1/w) without underflow; 1 − random() is in (0, 1], so ln is finite.
    return { option, weight, sortKey: Math.log(1 - random()) / weight };
  });
  const ordered = [...weighted].sort(
    (a, b) => b.sortKey - a.sortKey || compareKeys(a.option.key, b.option.key),
  );
  if (ordered.length <= firstRow) return ordered.map((item) => item.option);

  const low = lowerHalf(weighted.map((item) => item.weight));
  const isLow = (item: { weight: number }) => item.weight <= low;
  if (!ordered.slice(0, firstRow).some(isLow)) {
    const candidates = ordered
      .map((item, index) => ({ item, index }))
      .filter(({ item, index }) => index >= firstRow && isLow(item));
    const pick = candidates[Math.floor(random() * candidates.length)];
    if (pick !== undefined) {
      ordered.splice(pick.index, 1);
      ordered.splice(Math.floor(random() * firstRow), 0, pick.item);
    }
  }
  return ordered.map((item) => item.option);
}

/**
 * The weight up to which a brand is in the lower half: the weight of the brand in the middle
 * of the list sorted by weight. Brands of equal weight count alike, so when every brand weighs
 * the same, all are in the lower half and the first row needs no change.
 */
function lowerHalf(weights: readonly number[]): number {
  const sorted = [...weights].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;
}

function compareKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/* ---------- The seed of this visit ---------- */

const SEED_KEY = "fulla.brandOrder.seed";

/**
 * The seed of this visit: kept in sessionStorage, so the order stays while the tab is open
 * (back from a brand page = the same tiles), and a new visit (a new tab) gets a new order.
 * Without storage (private mode, blocked) every call gives a new seed.
 */
export function brandOrderSeed(
  storage: Pick<Storage, "getItem" | "setItem"> | null = sessionStorageOrNull(),
  fresh: () => number = () => Math.floor(Math.random() * 4294967296),
): number {
  try {
    const stored = storage?.getItem(SEED_KEY);
    if (stored != null && /^\d+$/.test(stored)) return Number(stored) >>> 0;
  } catch {
    // no storage: a new seed below
  }
  const seed = fresh() >>> 0;
  try {
    storage?.setItem(SEED_KEY, String(seed));
  } catch {
    // full or blocked: the order just won't survive a reload
  }
  return seed;
}

function sessionStorageOrNull(): Storage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}
