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
import {
  COLLECTION_THEMES,
  FEED_RULES,
  type CollectionTheme,
  type Season,
} from "./feedRules";
import { cardWeight, type DeckCard, type RankContext } from "./smartDeck";
import { fitsTheme, outfitAround, slotOf } from "../looks/outfit";
import { activeLooks, anchorOrder } from "../looks/rotation";

export {
  fitsTheme,
  NEUTRAL_COLORS,
  outfitAround,
  sectionOf,
  slotOf,
  type OutfitSlot,
} from "../looks/outfit";

export interface FeedCollection<T> {
  theme: CollectionTheme["key"];
  items: T[];
}

/** The themes of a season: those for every season and those for this one. */
export function themesOf(season: Season): CollectionTheme[] {
  return COLLECTION_THEMES.filter(
    (theme) => theme.seasons.length === 0 || theme.seasons.includes(season),
  );
}

/**
 * The next collection: the looks of these 3 days in the rotation's order (features/looks/
 * rotation.ts activeLooks, over the queue), tried in turn starting after the last shown one
 * (`ctx.memory.collections`); in each, the buyer's best theme-fitting things are the anchor
 * candidates, tried in the period's seeded order (anchorOrder), until one makes an outfit.
 * null when no look does.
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
  const date = new Date(ctx.now);
  const themes = activeLooks(date, ctx.seasonal.season, queue);
  for (let offset = 0; offset < themes.length; offset += 1) {
    const theme = themes[(ctx.memory.collections + offset) % themes.length]!;
    const best = queue
      .filter((card) => slotOf(card) !== null && fitsTheme(card, theme))
      .sort((a, b) => weightOf(b) - weightOf(a));
    for (const anchor of anchorOrder(theme, date, best)) {
      const items = outfitAround(anchor, queue, theme, weightOf);
      if (items !== null && items.length >= FEED_RULES.collectionMin) {
        return { theme: theme.key, items };
      }
    }
  }
  return null;
}
