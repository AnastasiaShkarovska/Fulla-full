/**
 * The looks' rotation (ADR-0031 п. 8): every 3 days (a «period», counted in UTC days) the looks
 * come in a new order, with new covers and new things — the same for everyone, from the date
 * alone (no randomness of the browser). Used by «Образ тижня» in the menu, the «Образи» page,
 * the swipe feed's collections and «Популярні категорії». Pure functions.
 *
 * Every random choice is seeded by a text («looks:<period>», «<theme>:cover:<period>»…):
 * mulberry32 over its FNV-1a hash. A choice that must differ from the previous period's
 * (the first look, a cover) is worked out period by period from ROTATION_EPOCH, so «the previous
 * one» is exactly what was shown then.
 */
import type { ProductCategory } from "../../api/types";
import {
  COLLECTION_THEMES,
  FEED_RULES,
  SEASON_BY_MONTH,
  type CollectionTheme,
  type Season,
} from "../feed/feedRules";
import type { DeckCard } from "../feed/smartDeck";
import { fitsTheme, outfitAround, slotOf } from "./outfit";

/** A look changes every this many days. */
export const LOOK_PERIOD_DAYS = 3;
/** A look is shown only with at least this many fitting things. */
export const LOOK_MIN_ITEMS = 3;
/** The first looks of a period that go to the end of the next one. */
export const LOOK_TOP = 4;
/** A cover is one of the first this many fitting things with a photo. */
export const LOOK_COVER_CANDIDATES = 12;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The period of a date: floor(UTC days since 1970 / 3) — the same everywhere. */
export function period(date: Date): number {
  return Math.floor(Math.floor(date.getTime() / DAY_MS) / LOOK_PERIOD_DAYS);
}

/** The first day (00:00 UTC) of a period. */
export function periodStart(value: number): Date {
  return new Date(value * LOOK_PERIOD_DAYS * DAY_MS);
}

/** The rotation is worked out from this period on (2026-12-01); earlier ones have no history. */
export const ROTATION_EPOCH = period(new Date(Date.UTC(2026, 11, 1)));

/* ---------- Seeded randomness ---------- */

/** FNV-1a, 32 bits. */
export function hashString(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** mulberry32: a small, fast, good-enough generator of 0 ≤ x < 1. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomOf(seed: string | number): () => number {
  return mulberry32(typeof seed === "number" ? seed : hashString(seed));
}

/** The items in an order fixed by `seed` (Fisher–Yates); the input is not changed. */
export function seededShuffle<T>(
  items: readonly T[],
  seed: string | number,
): T[] {
  const result = [...items];
  const random = randomOf(seed);
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

/* ---------- Which looks, in what order ---------- */

/** "MM-DD" of a date in UTC. */
function monthDay(date: Date): string {
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${month}-${day}`;
}

/** A holiday look only in its dates (UTC); any other look always. */
export function inDates(
  theme: Pick<CollectionTheme, "dates">,
  date: Date,
): boolean {
  if (theme.dates === undefined) return true;
  const today = monthDay(date);
  const { from, to } = theme.dates;
  return from <= to
    ? today >= from && today <= to
    : today >= from || today <= to;
}

function inSeason(theme: CollectionTheme, season: Season): boolean {
  return theme.seasons.length === 0 || theme.seasons.includes(season);
}

/** The season of a date in UTC (the rotation's own, the same everywhere). */
export function seasonOfUtc(date: Date): Season {
  return SEASON_BY_MONTH[date.getUTCMonth()]!;
}

/** The looks of a period in their order: shuffled, the previous period's first ones last. */
function arrange(
  themes: readonly CollectionTheme[],
  value: number,
  previousTop: readonly string[],
): CollectionTheme[] {
  const shuffled = seededShuffle(themes, `looks:${value}`);
  if (previousTop.length === 0) return shuffled;
  const fresh = shuffled.filter((t) => !previousTop.includes(t.key));
  const again = shuffled.filter((t) => previousTop.includes(t.key));
  if (fresh.length > 0) return [...fresh, ...again];
  // Every look was among the previous first ones: at least not the same first look.
  if (shuffled.length > 1 && shuffled[0]!.key === previousTop[0]) {
    return [...shuffled.slice(1), shuffled[0]!];
  }
  return shuffled;
}

/**
 * The looks shown at `date`: those of the season and of every season, the holiday ones only in
 * their dates, each only with ≥ LOOK_MIN_ITEMS fitting things among `cards`. In the period's
 * seeded order; the looks that were the first LOOK_TOP of the previous period go to the end
 * when there are others, so the first look never repeats two periods in a row.
 */
export function activeLooks<T extends DeckCard>(
  date: Date,
  season: Season,
  cards: readonly T[],
  themes: readonly CollectionTheme[] = COLLECTION_THEMES,
): CollectionTheme[] {
  const withThings = new Set(
    themes
      .filter(
        (theme) => countUpTo(cards, theme, LOOK_MIN_ITEMS) >= LOOK_MIN_ITEMS,
      )
      .map((theme) => theme.key),
  );
  const shownAt = (day: Date, daySeason: Season) =>
    themes.filter(
      (theme) =>
        withThings.has(theme.key) &&
        inSeason(theme, daySeason) &&
        inDates(theme, day),
    );
  const current = period(date);
  let previousTop: string[] = [];
  for (
    let value = Math.min(ROTATION_EPOCH, current);
    value < current;
    value++
  ) {
    const start = periodStart(value);
    previousTop = arrange(
      shownAt(start, seasonOfUtc(start)),
      value,
      previousTop,
    )
      .slice(0, LOOK_TOP)
      .map((theme) => theme.key);
  }
  return arrange(shownAt(date, season), current, previousTop);
}

/** How many cards fit the theme, counting only up to `limit`. */
function countUpTo<T extends DeckCard>(
  cards: readonly T[],
  theme: CollectionTheme,
  limit: number,
): number {
  let count = 0;
  for (const card of cards) {
    if (fitsTheme(card, theme) && ++count >= limit) break;
  }
  return count;
}

/* ---------- A look's cover and things ---------- */

/**
 * The cover: one of the first LOOK_COVER_CANDIDATES fitting things with a photo (in the order
 * of `cards`), seeded by the theme and the period, never the previous period's one when there
 * is another. null when no fitting thing has a photo.
 */
export function lookCover<T extends DeckCard & { photoUrl: string }>(
  theme: CollectionTheme,
  date: Date,
  cards: readonly T[],
): T | null {
  const candidates = cards
    .filter((card) => card.photoUrl !== "" && fitsTheme(card, theme))
    .slice(0, LOOK_COVER_CANDIDATES);
  const count = candidates.length;
  if (count === 0) return null;
  const current = period(date);
  let index = -1;
  for (
    let value = Math.min(ROTATION_EPOCH, current);
    value <= current;
    value++
  ) {
    const random = randomOf(`${theme.key}:cover:${value}`);
    let next = Math.floor(random() * count);
    if (next === index && count > 1) {
      next = (next + 1 + Math.floor(random() * (count - 1))) % count;
    }
    index = next;
  }
  return candidates[index]!;
}

/**
 * The order to try the anchors of a look's outfit in: the first `top` candidates (already in
 * the caller's order, best first) shuffled by the theme and the period — so the outfit is not
 * always built around the very first thing.
 */
export function anchorOrder<T>(
  theme: CollectionTheme,
  date: Date,
  candidates: readonly T[],
  top: number = FEED_RULES.collectionAnchors,
): T[] {
  return seededShuffle(
    candidates.slice(0, top),
    `${theme.key}:anchor:${period(date)}`,
  );
}

/**
 * The things of a look: an outfit like the feed's collections (outfitAround), its anchor chosen
 * by anchorOrder among the best fitting things (the order of `cards` = best first), then the
 * other fitting things in an order seeded by the theme and the period. Empty when nothing fits.
 */
export function lookItems<T extends DeckCard>(
  theme: CollectionTheme,
  date: Date,
  cards: readonly T[],
): T[] {
  const rank = new Map(cards.map((card, index) => [card.id, index]));
  const weightOf = (card: T) =>
    4 * (1 - (rank.get(card.id) ?? 0) / cards.length);
  const fitting = cards.filter((card) => fitsTheme(card, theme));
  let outfit: T[] = [];
  for (const anchor of anchorOrder(
    theme,
    date,
    fitting.filter((card) => slotOf(card) !== null),
  )) {
    const items = outfitAround(anchor, cards, theme, weightOf);
    if (items !== null && items.length >= FEED_RULES.collectionMin) {
      outfit = items;
      break;
    }
  }
  const inOutfit = new Set(outfit.map((card) => card.id));
  const others = seededShuffle(
    fitting.filter((card) => !inOutfit.has(card.id)),
    `${theme.key}:items:${period(date)}`,
  );
  return [...outfit, ...others];
}

/* ---------- «Популярні категорії» ---------- */

/**
 * The categories to feature (`count`): half the most popular (by `popularity`, e.g. the number
 * of things), half seeded by the period from the others of `all`. Only categories of `all`.
 */
export function featuredCategories(
  date: Date,
  popularity: Partial<Record<ProductCategory, number>>,
  all: readonly ProductCategory[],
  count = 6,
): ProductCategory[] {
  const ranked = [...all]
    .filter((key) => (popularity[key] ?? 0) > 0)
    .sort((a, b) => (popularity[b] ?? 0) - (popularity[a] ?? 0));
  const top = ranked.slice(0, Math.ceil(count / 2));
  const rest = seededShuffle(
    all.filter((key) => !top.includes(key)),
    `categories:${period(date)}`,
  );
  return [...top, ...rest].slice(0, count);
}
