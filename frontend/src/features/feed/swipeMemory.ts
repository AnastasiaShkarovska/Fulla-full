/**
 * What the swipe feed remembers about the buyer's decisions besides the brand scores
 * (ADR-0031): kept in this browser next to the viewed IDs (session.ts). Pure functions only.
 *
 * - `decisions`: every like / skip ever made here (the clock of «на наступні 30 карток» and of
 *   the warm-up of п. 2);
 * - `skipStreak`: «Не сьогодні» in a row; any like sets it to 0 (п. 7);
 * - `skipMarks`: brand + category + colour of the recent skips, each alive similarSkipCards
 *   decisions (п. 3);
 * - `seen`: how many cards of each brand, colour and category were decided (exploration, п. 2);
 * - `sinceCollection` / `collections`: cards since the last collection and collections shown (п. 8).
 */
import { brandKey } from "../catalog/catalog";
import { categoryOf } from "../../shared/categories";
import { cardColorKeys } from "../../shared/colors";
import type { ProductCategory } from "../../api/types";
import { FEED_RULES } from "./feedRules";

export interface SkipMark {
  brand: string;
  category: string;
  /** The first colour key of the card, or "" without a known colour. */
  color: string;
  /** `decisions` when the card was skipped. */
  at: number;
}

export interface SwipeMemory {
  decisions: number;
  skipStreak: number;
  skipMarks: readonly SkipMark[];
  seen: {
    brands: Readonly<Record<string, number>>;
    colors: Readonly<Record<string, number>>;
    categories: Readonly<Record<string, number>>;
  };
  sinceCollection: number;
  collections: number;
}

export const EMPTY_MEMORY: SwipeMemory = {
  decisions: 0,
  skipStreak: 0,
  skipMarks: [],
  seen: { brands: {}, colors: {}, categories: {} },
  sinceCollection: 0,
  collections: 0,
};

export type MemoryCard = {
  brandName: string;
  category?: ProductCategory;
  colors?: readonly { name: string }[];
};

/** The parts a card is «similar» by (п. 3): brand + category + first colour. */
export function similarityOf(card: MemoryCard): Omit<SkipMark, "at"> {
  return {
    brand: brandKey(card.brandName),
    category: categoryOf(card),
    color: cardColorKeys(card)[0] ?? "",
  };
}

function bump(
  counts: Readonly<Record<string, number>>,
  keys: readonly string[],
): Record<string, number> {
  const next = { ...counts };
  for (const key of keys) next[key] = (next[key] ?? 0) + 1;
  return next;
}

/** The memory after one like or skip of this card. */
export function recordSwipe(
  memory: SwipeMemory,
  card: MemoryCard,
  direction: "like" | "skip",
): SwipeMemory {
  const decisions = memory.decisions + 1;
  const marks = memory.skipMarks.filter(
    (mark) => decisions - mark.at <= FEED_RULES.similarSkipCards,
  );
  const similar = similarityOf(card);
  return {
    decisions,
    skipStreak: direction === "like" ? 0 : memory.skipStreak + 1,
    skipMarks:
      direction === "skip" ? [...marks, { ...similar, at: decisions }] : marks,
    seen: {
      brands: bump(memory.seen.brands, [similar.brand]),
      colors: bump(memory.seen.colors, cardColorKeys(card)),
      categories: bump(memory.seen.categories, [similar.category]),
    },
    sinceCollection: memory.sinceCollection + 1,
    collections: memory.collections,
  };
}

/** After a collection card was swiped (either way): the count starts again. */
export function recordCollection(memory: SwipeMemory): SwipeMemory {
  return {
    ...memory,
    sinceCollection: 0,
    collections: memory.collections + 1,
  };
}

/**
 * The factor of a card after recent «Не сьогодні» (п. 3): similarSkipFactor while a skip of the
 * same brand + category + colour is younger than similarSkipCards decisions, else 1.
 */
export function similarSkipFactor(
  card: MemoryCard,
  memory: SwipeMemory,
): number {
  const similar = similarityOf(card);
  const live = memory.skipMarks.some(
    (mark) =>
      memory.decisions - mark.at < FEED_RULES.similarSkipCards &&
      mark.brand === similar.brand &&
      mark.category === similar.category &&
      mark.color === similar.color,
  );
  return live ? FEED_RULES.similarSkipFactor : 1;
}

/** Is a surprise due now (п. 7): after every surpriseAfterSkips skips in a row. */
export function surpriseDue(memory: SwipeMemory): boolean {
  return (
    memory.skipStreak > 0 &&
    memory.skipStreak % FEED_RULES.surpriseAfterSkips === 0
  );
}

/** Is a collection due now (п. 8). */
export function collectionDue(memory: SwipeMemory): boolean {
  return memory.sinceCollection >= FEED_RULES.collectionEvery;
}

/** The exploration share of the next window (п. 2). */
export function exploreShare(memory: SwipeMemory): number {
  return memory.decisions < FEED_RULES.warmUpSwipes
    ? FEED_RULES.exploreShareWarmUp
    : FEED_RULES.exploreShare;
}

/* ---------- Reading stored data (session.ts): anything odd reads as empty ---------- */

function counts(value: unknown): Record<string, number> {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return {};
  const result: Record<string, number> = {};
  for (const [key, count] of Object.entries(value)) {
    if (typeof count === "number" && Number.isFinite(count) && count > 0) {
      result[key] = count;
    }
  }
  return result;
}

function natural(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : 0;
}

export function parseMemory(value: unknown): SwipeMemory {
  if (typeof value !== "object" || value === null) return EMPTY_MEMORY;
  const raw = value as Record<string, unknown>;
  const seen =
    typeof raw.seen === "object" && raw.seen !== null
      ? (raw.seen as Record<string, unknown>)
      : {};
  const marks = Array.isArray(raw.skipMarks) ? raw.skipMarks : [];
  return {
    decisions: natural(raw.decisions),
    skipStreak: natural(raw.skipStreak),
    skipMarks: marks
      .filter(
        (mark): mark is SkipMark =>
          typeof mark === "object" &&
          mark !== null &&
          typeof (mark as SkipMark).brand === "string" &&
          typeof (mark as SkipMark).category === "string" &&
          typeof (mark as SkipMark).color === "string" &&
          typeof (mark as SkipMark).at === "number",
      )
      .slice(-FEED_RULES.similarSkipCards),
    seen: {
      brands: counts(seen.brands),
      colors: counts(seen.colors),
      categories: counts(seen.categories),
    },
    sinceCollection: natural(raw.sinceCollection),
    collections: natural(raw.collections),
  };
}
