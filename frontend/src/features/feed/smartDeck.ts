/**
 * The order of the swipe deck (ADR-0031). Builds on brandAffinity.ts (brand scores with decay,
 * at most MAX_IN_A_ROW cards of one brand in a row) and «Персональна стрічка»
 * (shared/style/styleRanking.ts), and adds:
 *
 * 1. windows of windowSize cards: every brand with cards gets at least minPerBrand places in a
 *    window, and none more than maxBrandShare of it (while other brands have cards);
 * 2. in each window exploreShare of the places are drawn for exploration (brands, colours and
 *    categories the buyer has not seen or seen little), the rest by the card's weight;
 * 3. weights: brand score × style × season/weather × «Новинка» × «Популярне» (≤ ×1.5) × the
 *    fall after a similar «Не сьогодні»; one model at most once in modelSpacing cards;
 * 7. after surpriseAfterSkips skips in a row the first card is a surprise.
 *
 * Pure functions: the random source is a parameter, as in brandAffinity.ts. Nothing is fetched
 * here; the page passes the server's signals in.
 */
import type { ProductCategory, StylePreferences } from "../../api/types";
import type { CitySelection } from "../../shared/cities";
import { categoryOf } from "../../shared/categories";
import { cardColorKeys } from "../../shared/colors";
import { isPersonalOn } from "../../shared/style/stylePreferences";
import { styleMatch, type RankableCard } from "../../shared/style/styleRanking";
import { brandKey, hasStoreIn } from "../catalog/catalog";
import {
  affinityKey,
  brandWeight,
  MAX_IN_A_ROW,
  type BrandScores,
  type RandomSource,
} from "./brandAffinity";
import { FEED_RULES, type CardReason } from "./feedRules";
import {
  isNew,
  noveltyFactor,
  popularityFactor,
  type Popularity,
} from "./freshness";
import { seasonalFactor, type SeasonalProfile } from "./season";
import {
  exploreShare,
  similarSkipFactor,
  surpriseDue,
  type SwipeMemory,
} from "./swipeMemory";

export type DeckCard = Omit<RankableCard, "category"> & {
  category?: ProductCategory;
  collectionName?: string;
  modelKey?: string;
  publishedAt?: string;
  /** ADR-0036 «Новинка»: the server's rule and its dates (freshness.ts). */
  isNew?: boolean;
  firstPublishedAt?: string;
  newUntil?: string;
  brandStoreCities?: readonly string[];
};

/** Everything the ranking needs besides the cards. */
export interface RankContext {
  now: number;
  scores: BrandScores;
  /** The buyer's style; counts only while «Персональна стрічка» is on. */
  prefs: StylePreferences;
  seasonal: SeasonalProfile;
  popularity: Popularity;
  memory: SwipeMemory;
  /**
   * ADR-0037: the server's soft multiplier per brand (brandKey → 1.0–1.56: the level, the
   * new-brand boost); a brand that isn't listed has 1. Applied last, never a filter.
   */
  brandBoosts?: ReadonlyMap<string, number>;
}

export interface Weighed {
  weight: number;
  reasons: CardReason[];
}

/** The weight of a card for the «use» places, and why it is there (п. 9). */
export function cardWeight(card: DeckCard, ctx: RankContext): Weighed {
  const reasons: CardReason[] = [];
  let weight = brandWeight(ctx.scores, affinityKey(card));
  if (isPersonalOn(ctx.prefs)) {
    const match = styleMatch(card, ctx.prefs, undefined, brandKey);
    weight *= Math.max(
      FEED_RULES.minStyleFactor,
      1 + match.score * FEED_RULES.styleScoreFactor,
    );
    if (match.matched) reasons.push("forYou");
  }
  const seasonal = seasonalFactor(card, ctx.seasonal);
  weight *= seasonal.factor;
  if (seasonal.cold) reasons.push("cold");
  // «Новинка» (ADR-0036): the server's isNew, the boost by the first publication.
  if (isNew(card, ctx.now)) {
    weight *= noveltyFactor(card, ctx.now);
    reasons.push("new");
  }
  weight *= popularityFactor(card.id, ctx.popularity);
  if (ctx.popularity.top.has(card.id)) reasons.push("popular");
  weight *= similarSkipFactor(card, ctx.memory);
  weight *= ctx.brandBoosts?.get(brandKey(card.brandName)) ?? 1;
  return { weight, reasons };
}

/**
 * The reasons of a placed card: its weight's, plus «Новий бренд для тебе» for an exploration or
 * surprise card of a brand the buyer has not decided on yet.
 */
function entryReasons(
  card: DeckCard,
  kind: SlotKind,
  weighed: Weighed,
  memory: SwipeMemory,
): CardReason[] {
  if (
    kind !== "use" &&
    (memory.seen.brands[brandKey(card.brandName)] ?? 0) === 0
  ) {
    return [...weighed.reasons, "newBrand"];
  }
  return weighed.reasons;
}

/** How new the card is to the buyer: unseen brand, colour, category count most (п. 2). */
export function explorationWeight(card: DeckCard, memory: SwipeMemory): number {
  const novelty = (count: number, unseen: number): number =>
    count === 0 ? unseen : count < FEED_RULES.littleSeen ? unseen / 2 : 0;
  const colors = cardColorKeys(card);
  const colorNovelty =
    colors.length === 0
      ? 0
      : Math.max(
          ...colors.map((color) => novelty(memory.seen.colors[color] ?? 0, 2)),
        );
  return (
    0.1 +
    novelty(memory.seen.brands[brandKey(card.brandName)] ?? 0, 3) +
    colorNovelty +
    novelty(memory.seen.categories[categoryOf(card)] ?? 0, 2)
  );
}

export type SlotKind = "use" | "explore" | "surprise";

export interface DeckEntry<T> {
  card: T;
  kind: SlotKind;
  reasons: CardReason[];
}

/** A random index by weight. */
function drawIndex(weights: readonly number[], random: RandomSource): number {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0) return Math.floor(random() * weights.length);
  let point = random() * total;
  for (let index = 0; index < weights.length; index += 1) {
    point -= weights[index]!;
    if (point < 0) return index;
  }
  return weights.length - 1;
}

/** `count` places of `size` marked for exploration, spread at random. */
function exploreSlots(
  size: number,
  count: number,
  random: RandomSource,
): boolean[] {
  const slots = Array.from({ length: size }, (_, index) => index < count);
  for (let index = slots.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [slots[index], slots[other]] = [slots[other]!, slots[index]!];
  }
  return slots;
}

/**
 * The surprise of п. 7: the most liked card of all buyers in the last 24 hours, else a card of
 * a category the buyer has not seen (the least seen one), drawn at random among equals.
 */
export function pickSurprise<T extends DeckCard>(
  cards: readonly T[],
  ctx: RankContext,
  random: RandomSource,
): T | null {
  if (cards.length === 0) return null;
  const liked = cards
    .filter((card) => (ctx.popularity.likes.get(card.id) ?? 0) > 0)
    .sort(
      (a, b) =>
        (ctx.popularity.likes.get(b.id) ?? 0) -
        (ctx.popularity.likes.get(a.id) ?? 0),
    );
  if (liked.length > 0) return liked[0]!;
  const seenOf = (card: T): number =>
    ctx.memory.seen.categories[categoryOf(card)] ?? 0;
  const least = Math.min(...cards.map(seenOf));
  const candidates = cards.filter((card) => seenOf(card) === least);
  return candidates[Math.floor(random() * candidates.length)]!;
}

interface WindowState {
  /** Brand keys of the cards already placed (oldest first): the run limit. */
  history: string[];
  /** Model key → deck position of its last card. */
  modelAt: Map<string, number>;
  /** Places each brand got so far (seeded by what the buyer has seen): the fairness order. */
  shown: Map<string, number>;
  position: number;
}

/** True when the last MAX_IN_A_ROW keys of `history` are all `key`. */
function fullRun(history: readonly string[], key: string): boolean {
  if (history.length < MAX_IN_A_ROW) return false;
  return history.slice(-MAX_IN_A_ROW).every((item) => item === key);
}

/**
 * One window: places drawn by kind under the brand cap and the model spacing, then the brand
 * quota (a brand missing from the window takes a place of the brand with the most), then the
 * order inside it (weight first, never more than MAX_IN_A_ROW of a brand in a row).
 */
function drawWindow<T extends DeckCard>(
  pool: T[],
  ctx: RankContext,
  random: RandomSource,
  state: WindowState,
  weights: Map<string, Weighed>,
  exploration: Map<string, number>,
): DeckEntry<T>[] {
  const size = Math.min(FEED_RULES.windowSize, pool.length);
  const brandOf = (card: T) => brandKey(card.brandName);
  const brands = new Set(pool.map(brandOf));
  // The cap holds while the other brands can fill the window.
  let cap = Math.max(1, Math.floor(size * FEED_RULES.maxBrandShare));
  if (brands.size * cap < size) cap = Math.ceil(size / brands.size);
  const exploreCount = Math.round(size * exploreShare(ctx.memory));
  const slots = exploreSlots(size, exploreCount, random);

  const picked: { card: T; kind: SlotKind }[] = [];
  const inWindow = new Map<string, number>();
  const taken = new Set<string>();
  // The order inside the window is drawn later, so a card may land on its first place: the
  // spacing is counted from the window's start.
  const modelOk = (card: T) =>
    card.modelKey === undefined ||
    !state.modelAt.has(card.modelKey) ||
    state.position - state.modelAt.get(card.modelKey)! >=
      FEED_RULES.modelSpacing;
  const windowModels = new Set<string>();

  for (const explore of slots) {
    const free = pool.filter(
      (card) =>
        !taken.has(card.id) &&
        (card.modelKey === undefined || !windowModels.has(card.modelKey)),
    );
    const underCap = free.filter(
      (card) => (inWindow.get(brandOf(card)) ?? 0) < cap && modelOk(card),
    );
    const candidates =
      underCap.length > 0
        ? underCap
        : free.filter(modelOk).length > 0
          ? free.filter(modelOk)
          : free;
    if (candidates.length === 0) break;
    const index = drawIndex(
      candidates.map((card) =>
        explore ? exploration.get(card.id)! : weights.get(card.id)!.weight,
      ),
      random,
    );
    const card = candidates[index]!;
    picked.push({ card, kind: explore ? "explore" : "use" });
    taken.add(card.id);
    if (card.modelKey !== undefined) windowModels.add(card.modelKey);
    inWindow.set(brandOf(card), (inWindow.get(brandOf(card)) ?? 0) + 1);
  }

  // The quota: brands with cards but no place yet, the least shown first.
  const missing = [...brands]
    .filter((brand) => (inWindow.get(brand) ?? 0) < FEED_RULES.minPerBrand)
    .sort(
      (a, b) =>
        (state.shown.get(a) ?? 0) - (state.shown.get(b) ?? 0) ||
        a.localeCompare(b),
    );
  const added = new Set<string>();
  for (const brand of missing) {
    // The brand with the most places gives up its weakest card; when every brand has just one,
    // the one shown most so far does (more brands than places: they take turns by window).
    let richest: string | null = null;
    for (const [key, count] of inWindow) {
      if (count > FEED_RULES.minPerBrand) {
        if (richest === null || count > inWindow.get(richest)!) richest = key;
      }
    }
    if (richest === null) {
      const shownOf = (key: string) => state.shown.get(key) ?? 0;
      for (const [key, count] of inWindow) {
        if (count === 0 || added.has(key)) continue;
        if (shownOf(key) <= shownOf(brand)) continue;
        if (richest === null || shownOf(key) > shownOf(richest)) richest = key;
      }
    }
    if (richest === null) continue;
    const own = pool.filter(
      (card) =>
        brandOf(card) === brand &&
        !taken.has(card.id) &&
        modelOk(card) &&
        (card.modelKey === undefined || !windowModels.has(card.modelKey)),
    );
    if (own.length === 0) continue;
    const best = own.reduce((a, b) =>
      weights.get(b.id)!.weight > weights.get(a.id)!.weight ? b : a,
    );
    let weakest = -1;
    picked.forEach((entry, index) => {
      if (brandOf(entry.card) !== richest) return;
      if (
        weakest === -1 ||
        weights.get(entry.card.id)!.weight <
          weights.get(picked[weakest]!.card.id)!.weight
      ) {
        weakest = index;
      }
    });
    const removed = picked[weakest]!.card;
    taken.delete(removed.id);
    if (removed.modelKey !== undefined) windowModels.delete(removed.modelKey);
    picked[weakest] = { card: best, kind: picked[weakest]!.kind };
    taken.add(best.id);
    if (best.modelKey !== undefined) windowModels.add(best.modelKey);
    inWindow.set(richest, inWindow.get(richest)! - 1);
    inWindow.set(brand, (inWindow.get(brand) ?? 0) + 1);
    added.add(brand);
  }

  // The order inside the window: by weight, never a third card of one brand in a row.
  const left = [...picked];
  const result: DeckEntry<T>[] = [];
  while (left.length > 0) {
    const allowed = left.filter(
      (entry) => !fullRun(state.history, brandOf(entry.card)),
    );
    const from = allowed.length > 0 ? allowed : left;
    const chosen =
      from[
        drawIndex(
          from.map((entry) => weights.get(entry.card.id)!.weight),
          random,
        )
      ]!;
    left.splice(left.indexOf(chosen), 1);
    result.push({
      card: chosen.card,
      kind: chosen.kind,
      reasons: entryReasons(
        chosen.card,
        chosen.kind,
        weights.get(chosen.card.id)!,
        ctx.memory,
      ),
    });
    state.history.push(brandOf(chosen.card));
    if (chosen.card.modelKey !== undefined) {
      state.modelAt.set(chosen.card.modelKey, state.position);
    }
    state.shown.set(
      brandOf(chosen.card),
      (state.shown.get(brandOf(chosen.card)) ?? 0) + 1,
    );
    state.position += 1;
  }
  return result;
}

interface SmartDeckOptions {
  random: RandomSource;
  /** Cards already on screen, in order: never moved. */
  head?: readonly string[];
  /** The buyer's place: cards of brands with a shop there come first (as before). */
  selection?: CitySelection;
  /** Brand keys (brandKey) of the cards just decided, oldest first: the run limit. */
  recentBrands?: readonly string[];
}

/**
 * The whole deck: the `head` cards keep their places; then, when due, the surprise; then the
 * rest window by window — the brands with a shop in the buyer's place first, then the others.
 */
export function arrangeSmartDeck<T extends DeckCard>(
  cards: readonly T[],
  ctx: RankContext,
  {
    random,
    head = [],
    selection = { kind: "all" },
    recentBrands = [],
  }: SmartDeckOptions,
): DeckEntry<T>[] {
  const byId = new Map(cards.map((card) => [card.id, card]));
  const weights = new Map(
    cards.map((card) => [card.id, cardWeight(card, ctx)]),
  );
  const exploration = new Map(
    cards.map((card) => [card.id, explorationWeight(card, ctx.memory)]),
  );
  const result: DeckEntry<T>[] = [];
  for (const id of head) {
    const card = byId.get(id);
    if (card === undefined) continue;
    result.push({ card, kind: "use", reasons: weights.get(id)!.reasons });
    byId.delete(id);
  }
  const state: WindowState = {
    history: [
      ...recentBrands,
      ...result.map((e) => brandKey(e.card.brandName)),
    ],
    modelAt: new Map(),
    shown: new Map(Object.entries(ctx.memory.seen.brands)),
    position: result.length,
  };
  result.forEach((entry, index) => {
    if (entry.card.modelKey !== undefined)
      state.modelAt.set(entry.card.modelKey, index);
  });
  if (surpriseDue(ctx.memory)) {
    const surprise = pickSurprise([...byId.values()], ctx, random);
    if (surprise !== null) {
      byId.delete(surprise.id);
      result.push({
        card: surprise,
        kind: "surprise",
        reasons: entryReasons(
          surprise,
          "surprise",
          weights.get(surprise.id)!,
          ctx.memory,
        ),
      });
      state.history.push(brandKey(surprise.brandName));
      if (surprise.modelKey !== undefined)
        state.modelAt.set(surprise.modelKey, state.position);
      state.position += 1;
    }
  }
  const rest = [...byId.values()];
  const near =
    selection.kind === "all"
      ? []
      : rest.filter((card) => hasStoreIn(card, selection));
  const far =
    near.length === 0 ? rest : rest.filter((card) => !near.includes(card));
  // Only the next windowsAhead windows are drawn (the deck is drawn again after every
  // decision); the cards after them follow by weight.
  let windows = 0;
  const later: T[] = [];
  for (const group of [near, far]) {
    const pool = [...group];
    while (pool.length > 0) {
      if (windows >= FEED_RULES.windowsAhead) {
        later.push(...pool);
        break;
      }
      windows += 1;
      const window = drawWindow(pool, ctx, random, state, weights, exploration);
      if (window.length === 0) break;
      const ids = new Set(window.map((entry) => entry.card.id));
      for (let index = pool.length - 1; index >= 0; index -= 1) {
        if (ids.has(pool[index]!.id)) pool.splice(index, 1);
      }
      result.push(...window);
    }
  }
  later.sort((a, b) => weights.get(b.id)!.weight - weights.get(a.id)!.weight);
  for (const card of later) {
    result.push({ card, kind: "use", reasons: weights.get(card.id)!.reasons });
  }
  return result;
}

/** The reason shown over a card (п. 9): the first that applies, in this order. */
export const REASON_ORDER: readonly CardReason[] = [
  "forYou",
  "cold",
  "new",
  "popular",
  "newBrand",
];

export function mainReason(reasons: readonly CardReason[]): CardReason | null {
  return REASON_ORDER.find((reason) => reasons.includes(reason)) ?? null;
}
