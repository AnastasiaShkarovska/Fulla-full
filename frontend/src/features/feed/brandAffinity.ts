/**
 * Simple personalisation of the swipe feed by brand, kept only in this browser (session.ts).
 *
 * Every like/skip first fades all scores (× DECAY), then gives the card's brand +1 (like) or
 * −1 (skip). A brand's weight is 2^score, clamped to [MIN_WEIGHT, MAX_WEIGHT]: a liked brand
 * comes up more often, a skipped one less often, but never disappears. The next card is drawn
 * brand first (by weight, not by its number of cards), then a random card of that brand, and
 * one brand never fills more than MAX_IN_A_ROW places in a row while another brand is left.
 *
 * Pure functions only (no React, no storage); the random source is a parameter.
 */
import type { CitySelection } from "../../shared/cities";
import { brandKey, hasStoreIn } from "../catalog/catalog";

/** Every decision first multiplies all scores by this: old taste fades. */
export const DECAY = 0.85;
/** Added to the card's brand on a like. */
export const LIKE_STEP = 1;
/** Taken from the card's brand on «Не сьогодні». */
export const SKIP_STEP = 1;
/** Scores closer to 0 than this are dropped, so the stored map stays small. */
export const MIN_SCORE = 0.05;
/** A brand's weight is 2^score, but never below this (a skipped brand still comes up)… */
export const MIN_WEIGHT = 0.25;
/** …and never above this (a liked brand doesn't take over the whole feed). */
export const MAX_WEIGHT = 4;
/** At most this many cards of one brand in a row while another brand has cards. */
export const MAX_IN_A_ROW = 2;

/** Brand (or collection) key → score; a missing key is 0. */
export type BrandScores = Readonly<Record<string, number>>;

export const NO_SCORES: BrandScores = {};

/** A number in [0, 1), like Math.random; tests pass a seeded one. */
export type RandomSource = () => number;

type BrandedCard = {
  id: string;
  brandName: string;
  collectionName?: string;
};

/**
 * Whose taste a card counts for: its collection of a marketplace brand (ADR-0020, «Всі. Свої»
 * → «SIL'»), else its brand. Normalised by brandKey, so «MINT» and «Mint» are one.
 */
export function affinityKey(card: {
  brandName: string;
  collectionName?: string;
}): string {
  const brand = brandKey(card.brandName);
  return card.collectionName !== undefined && card.collectionName !== ""
    ? `${brand}/${brandKey(card.collectionName)}`
    : brand;
}

/** The scores after one like or skip of a card with this key. */
export function recordDecision(
  scores: BrandScores,
  key: string,
  direction: "like" | "skip",
): BrandScores {
  const next: Record<string, number> = {};
  for (const [brand, score] of Object.entries(scores)) {
    next[brand] = score * DECAY;
  }
  next[key] =
    (next[key] ?? 0) + (direction === "like" ? LIKE_STEP : -SKIP_STEP);
  for (const [brand, score] of Object.entries(next)) {
    if (Math.abs(score) < MIN_SCORE) delete next[brand];
  }
  return next;
}

/** clamp(2^score, MIN_WEIGHT, MAX_WEIGHT); 1 for a brand without a score. */
export function brandWeight(scores: BrandScores, key: string): number {
  const score = scores[key] ?? 0;
  return Math.min(MAX_WEIGHT, Math.max(MIN_WEIGHT, 2 ** score));
}

/** A key drawn from `keys` with probability proportional to its weight. */
export function pickWeighted(
  keys: readonly string[],
  scores: BrandScores,
  random: RandomSource,
): string {
  const weights = keys.map((key) => brandWeight(scores, key));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let point = random() * total;
  for (let index = 0; index < keys.length; index += 1) {
    point -= weights[index]!;
    if (point < 0) return keys[index]!;
  }
  return keys[keys.length - 1]!;
}

/** True when the last MAX_IN_A_ROW keys of `history` are all `key`. */
function fullRun(history: readonly string[], key: string): boolean {
  if (history.length < MAX_IN_A_ROW) return false;
  return history.slice(-MAX_IN_A_ROW).every((item) => item === key);
}

interface OrderOptions {
  scores: BrandScores;
  random: RandomSource;
  /** Keys of the cards just before the first one ordered here (oldest first): the run limit. */
  recentKeys?: readonly string[];
}

/**
 * All `cards` in a drawn order: each place takes a brand by weight (a brand that already had
 * MAX_IN_A_ROW places in a row is left out while another brand has cards), then a random card
 * of it. When only one brand is left, all its cards follow.
 */
export function orderByAffinity<T extends BrandedCard>(
  cards: readonly T[],
  { scores, random, recentKeys = [] }: OrderOptions,
): T[] {
  const byKey = new Map<string, T[]>();
  for (const card of cards) {
    const key = affinityKey(card);
    const group = byKey.get(key);
    if (group) group.push(card);
    else byKey.set(key, [card]);
  }
  const history = [...recentKeys];
  const result: T[] = [];
  while (byKey.size > 0) {
    const keys = [...byKey.keys()];
    const allowed = keys.filter((key) => !fullRun(history, key));
    const key = pickWeighted(
      allowed.length > 0 ? allowed : keys,
      scores,
      random,
    );
    const group = byKey.get(key)!;
    const [card] = group.splice(Math.floor(random() * group.length), 1);
    result.push(card!);
    history.push(key);
    if (group.length === 0) byKey.delete(key);
  }
  return result;
}

interface DeckOptions extends OrderOptions {
  /** Cards already on screen, in order (the top card, the one under it): never moved. */
  head?: readonly string[];
  /** The buyer's place: cards of brands with a shop there stay first (sortByStoreIn). */
  selection?: CitySelection;
}

/**
 * The swipe queue: the `head` cards that are still in `cards` keep their places, then the
 * rest by affinity — first the brands with a shop in the buyer's place, then the others, as
 * the feed did before personalisation.
 */
export function arrangeDeck<
  T extends BrandedCard & {
    brandStoreCities?: readonly string[];
  },
>(
  cards: readonly T[],
  {
    head = [],
    selection = { kind: "all" },
    scores,
    random,
    recentKeys = [],
  }: DeckOptions,
): T[] {
  const byId = new Map(cards.map((card) => [card.id, card]));
  const fixed: T[] = [];
  for (const id of head) {
    const card = byId.get(id);
    if (card === undefined) continue;
    fixed.push(card);
    byId.delete(id);
  }
  const rest = cards.filter((card) => byId.has(card.id));
  const near =
    selection.kind === "all"
      ? []
      : rest.filter((card) => hasStoreIn(card, selection));
  const far =
    near.length === 0 ? rest : rest.filter((card) => !near.includes(card));
  const result = [...fixed];
  for (const group of [near, far]) {
    result.push(
      ...orderByAffinity(group, {
        scores,
        random,
        recentKeys: [...recentKeys, ...result.map(affinityKey)],
      }),
    );
  }
  return result;
}

/**
 * The scores after a swipe, given what the queue did with it (swipeOutcome): a like refused by
 * the «Вподобане» limit (`blocked`) and a second decision on the same card (the reducer returns
 * the same progress) change nothing.
 */
export function scoresAfterSwipe(
  scores: BrandScores,
  before: unknown,
  outcome: { progress: unknown; blocked: boolean },
  card: { brandName: string; collectionName?: string },
  direction: "left" | "right",
): BrandScores {
  if (outcome.blocked || outcome.progress === before) return scores;
  return recordDecision(
    scores,
    affinityKey(card),
    direction === "right" ? "like" : "skip",
  );
}
