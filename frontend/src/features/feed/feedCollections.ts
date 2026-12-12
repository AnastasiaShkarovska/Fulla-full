/**
 * Collection cards in the swipe feed (ADR-0031 п. 8): about every collectionEvery cards, a
 * theme of the season («Образ на побачення», «Офіс»…) as ONE OUTFIT from the current queue (so
 * under the current filters) — things that are worn together:
 *
 * - slots, never two of a kind: «верх + низ (+ накидка)» or «сукня + накидка» (a jacket,
 *   outerwear or a cardigan);
 * - the first thing (the anchor) fits the theme and is the buyer's best by weight; the others
 *   go with it, theme-fitting ones first;
 * - colours: neutral ones (NEUTRAL_COLORS) go with everything, at most one accent colour in
 *   the outfit; a theme with colours («Все бежеве») wants them in every thing;
 * - one section: a women's thing never with a men's one (by gender, else by the name);
 * - different brands preferred, never the same model twice.
 *
 * null when no theme makes an outfit. Pure functions only.
 */
import { categoryOf } from "../../shared/categories";
import {
  cardColorKeys,
  isColorKey,
  matchesColors,
  type ColorKey,
} from "../../shared/colors";
import { brandKey } from "../catalog/catalog";
import {
  COLLECTION_THEMES,
  FEED_RULES,
  type CollectionTheme,
  type Season,
} from "./feedRules";
import { cardWeight, type DeckCard, type RankContext } from "./smartDeck";

export interface FeedCollection<T> {
  theme: CollectionTheme["key"];
  items: T[];
}

/** Does the product fit the theme: its colour (if the theme has colours) and its kind. */
const themeCache = new WeakMap<object, Map<string, boolean>>();

export function fitsTheme(card: DeckCard, theme: CollectionTheme): boolean {
  let byTheme = themeCache.get(card);
  if (byTheme === undefined) {
    byTheme = new Map();
    themeCache.set(card, byTheme);
  }
  let fits = byTheme.get(theme.key);
  if (fits === undefined) {
    fits = fitsThemeUncached(card, theme);
    byTheme.set(theme.key, fits);
  }
  return fits;
}

function fitsThemeUncached(card: DeckCard, theme: CollectionTheme): boolean {
  const colors = theme.colors.filter(isColorKey) as ColorKey[];
  if (colors.length > 0 && !matchesColors(card, colors)) return false;
  if (theme.categories.length === 0 && theme.words.length === 0) return true;
  if ((theme.categories as readonly string[]).includes(categoryOf(card)))
    return true;
  const name = card.name.toLocaleLowerCase("uk");
  return theme.words.some((word) => name.includes(word));
}

/** The themes of a season: those for every season and those for this one. */
export function themesOf(season: Season): CollectionTheme[] {
  return COLLECTION_THEMES.filter(
    (theme) => theme.seasons.length === 0 || theme.seasons.includes(season),
  );
}

/** Colours that go with everything (shared/colors.ts keys). */
export const NEUTRAL_COLORS: ReadonlySet<ColorKey> = new Set<ColorKey>([
  "white",
  "black",
  "gray",
  "beige",
  "brown",
  "milky",
  "cream",
  "sand",
  "navy",
]);

/** The slot of a thing in an outfit; null: it is not worn in one (suits, home, other). */
export type OutfitSlot = "top" | "bottom" | "dress" | "layer";

const slotCache = new WeakMap<object, OutfitSlot | null>();
const sectionCache = new WeakMap<object, "women" | "men" | null>();
const accentCache = new WeakMap<object, boolean>();

/** Remembered per card object: a collection is built over the whole queue many times. */
function cached<V>(
  cache: WeakMap<object, V>,
  card: DeckCard,
  make: () => V,
): V {
  if (cache.has(card)) return cache.get(card) as V;
  const value = make();
  cache.set(card, value);
  return value;
}

export function slotOf(card: DeckCard): OutfitSlot | null {
  return cached(slotCache, card, () => slotOfUncached(card));
}

function slotOfUncached(card: DeckCard): OutfitSlot | null {
  switch (categoryOf(card)) {
    case "tops":
    case "shirts":
      return "top";
    case "knitwear":
      return /кардиган|cardigan/i.test(card.name) ? "layer" : "top";
    case "skirts":
    case "trousers":
    case "shorts":
      return "bottom";
    case "dresses":
    case "jumpsuits":
      return "dress";
    case "jackets":
    case "outerwear":
      return "layer";
    default:
      return null;
  }
}

/** The slots of the outfit built around a thing of this slot, in the order shown. */
function slotsAround(slot: OutfitSlot): {
  needed: OutfitSlot[];
  optional: OutfitSlot[];
} {
  return slot === "dress"
    ? { needed: ["dress", "layer"], optional: [] }
    : { needed: ["top", "bottom"], optional: ["layer"] };
}

/** «women» / «men» of a card: its gender, else its name; null = either. */
export function sectionOf(card: DeckCard): "women" | "men" | null {
  return cached(sectionCache, card, () => sectionOfUncached(card));
}

function sectionOfUncached(card: DeckCard): "women" | "men" | null {
  const gender = (card as { gender?: string }).gender;
  if (gender === "WOMEN") return "women";
  if (gender === "MEN") return "men";
  const name = card.name.toLocaleLowerCase("uk");
  const women = /жіноч|women|woman/.test(name);
  const men = /чоловіч|\bmen\b|\bmen's\b|\bman\b/.test(name);
  if (women === men) return null;
  return women ? "women" : "men";
}

/** Is the card an accent (a colour that is not neutral)? Unknown colour: no, it may join. */
function isAccent(card: DeckCard): boolean {
  return cached(accentCache, card, () => isAccentUncached(card));
}

function isAccentUncached(card: DeckCard): boolean {
  const keys = cardColorKeys(card);
  return keys.length > 0 && !keys.every((key) => NEUTRAL_COLORS.has(key));
}

/**
 * The outfit around `anchor`, or null when its needed slots cannot be filled. `weightOf` ranks
 * the candidates; theme-fitting ones and other brands come first.
 */
export function outfitAround<T extends DeckCard>(
  anchor: T,
  queue: readonly T[],
  theme: CollectionTheme,
  weightOf: (card: T) => number,
): T[] | null {
  const anchorSlot = slotOf(anchor);
  if (anchorSlot === null) return null;
  const { needed, optional } = slotsAround(anchorSlot);
  const section = sectionOf(anchor);
  const themeColors = theme.colors.filter(isColorKey) as ColorKey[];
  const chosen = new Map<OutfitSlot, T>([[anchorSlot, anchor]]);
  const models = new Set([anchor.modelKey ?? anchor.id]);
  const brands = new Set([brandKey(anchor.brandName)]);
  let accents = isAccent(anchor) ? 1 : 0;

  const fill = (slot: OutfitSlot): boolean => {
    if (chosen.has(slot)) return true;
    let best: { card: T; score: number } | null = null;
    for (const card of queue) {
      if (slotOf(card) !== slot) continue;
      if (models.has(card.modelKey ?? card.id)) continue;
      const cardSection = sectionOf(card);
      if (section !== null && cardSection !== null && cardSection !== section)
        continue;
      if (themeColors.length > 0 && !matchesColors(card, themeColors)) continue;
      const accent = isAccent(card);
      if (accent && accents >= 1) continue;
      // Theme-fitting things first, then another brand, then the buyer's weight.
      const score =
        (fitsTheme(card, theme) ? 4 : 0) +
        (brands.has(brandKey(card.brandName)) ? 0 : 2) +
        Math.min(1.9, weightOf(card) / 4);
      if (best === null || score > best.score) best = { card, score };
    }
    if (best === null) return false;
    chosen.set(slot, best.card);
    models.add(best.card.modelKey ?? best.card.id);
    brands.add(brandKey(best.card.brandName));
    if (isAccent(best.card)) accents += 1;
    return true;
  };

  for (const slot of needed) if (!fill(slot)) return null;
  for (const slot of optional) fill(slot);
  return [...needed, ...optional]
    .map((slot) => chosen.get(slot))
    .filter((card): card is T => card !== undefined);
}

/**
 * The next collection: themes are tried in turn starting after the last shown one
 * (`ctx.memory.collections`); in each, the theme-fitting things best for the buyer are tried as
 * the anchor of an outfit (outfitAround) until one makes it. null when no theme does.
 */
export function buildCollection<T extends DeckCard>(
  queue: readonly T[],
  ctx: RankContext,
): FeedCollection<T> | null {
  const weights = new Map<string, number>();
  const weightOf = (card: T): number => {
    let weight = weights.get(card.id);
    if (weight === undefined) {
      weight = cardWeight(card, ctx).weight;
      weights.set(card.id, weight);
    }
    return weight;
  };
  const themes = themesOf(ctx.seasonal.season);
  for (let offset = 0; offset < themes.length; offset += 1) {
    const theme = themes[(ctx.memory.collections + offset) % themes.length]!;
    const anchors = queue
      .filter((card) => slotOf(card) !== null && fitsTheme(card, theme))
      .sort((a, b) => weightOf(b) - weightOf(a))
      .slice(0, FEED_RULES.collectionAnchors);
    for (const anchor of anchors) {
      const items = outfitAround(anchor, queue, theme, weightOf);
      if (items !== null && items.length >= FEED_RULES.collectionMin) {
        return { theme: theme.key, items };
      }
    }
  }
  return null;
}
