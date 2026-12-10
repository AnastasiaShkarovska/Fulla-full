/**
 * «Персональна стрічка»: the order of the swipe feed and «Усі товари» for the buyer's style
 * preferences (stylePreferences.ts). A SOFT boost, never a filter: every card stays, cards that
 * match come earlier, «Не люблю» colours later — and every DIVERSE_EVERY-th place goes to a card
 * that does not match and is not of a favourite brand, so other (also small) brands keep coming
 * up («без упереджень»).
 *
 * Style, fit and occasion have no tags yet: they are found by words in the card's name,
 * description, material and category. Pure functions only.
 */
import type { ProductCategory, StylePreferences } from "../../api/types";
import { matchesColors, isColorKey, type ColorKey } from "../colors";
import { categoryLabels } from "../messages.uk";
import { sizeKey } from "../sizes";
import { isEmptyStyle } from "./stylePreferences";

/** Every 4th place is a diverse card: 25% of the feed (the 20–30% of the product rule). */
export const DIVERSE_EVERY = 4;

/** What a score is made of (the weights are relative). */
export const WEIGHTS = {
  brand: 3,
  color: 2,
  dislikedColor: -4,
  category: 2,
  inBudget: 1,
  outOfBudget: -1,
  size: 1.5,
  noSize: -1,
  style: 1,
  occasion: 1,
  fit: 1,
} as const;

/** «Під тебе» needs at least this score and one reason of its own (not only budget/size). */
export const MATCH_MIN_SCORE = 2;

export type StyleReason = keyof typeof WEIGHTS;

export interface RankableCard {
  id: string;
  name: string;
  brandName: string;
  priceUah: number;
  category?: ProductCategory | string;
  description?: string;
  material?: string;
  colors?: readonly { name: string }[];
  sizes?: readonly { label: string; available: boolean }[];
}

/* ---------- words of the styles, fits and occasions (Ukrainian stems and English) ---------- */

const STYLE_WORDS: Readonly<Record<string, readonly string[]>> = {
  basic: ["базов", "basic", "однотон", "футболк", "лонгслів", "майк"],
  classic: [
    "класи",
    "classic",
    "жакет",
    "піджак",
    "сорочк",
    "брюк",
    "тренч",
    "пальто",
  ],
  casual: ["кежуал", "casual", "джинс", "світшот", "худі", "повсякден"],
  sport: [
    "спорт",
    "sport",
    "легінс",
    "лосин",
    "тренув",
    "джогер",
    "велосипедк",
  ],
  street: [
    "стріт",
    "street",
    "оверсайз",
    "oversize",
    "карго",
    "бомбер",
    "графіті",
  ],
  romantic: [
    "романт",
    "мереж",
    "рюш",
    "волан",
    "квітков",
    "шифон",
    "бант",
    "ніжн",
  ],
  minimal: ["мінімал", "minimal", "лаконіч", "однотон"],
  ethno: ["вишив", "етно", "ethno", "орнамент", "народн"],
  evening: [
    "вечірн",
    "evening",
    "коктейл",
    "атлас",
    "сатин",
    "оксамит",
    "паєтк",
    "корсет",
  ],
};

const FIT_WORDS: Readonly<Record<string, readonly string[]>> = {
  fitted: [
    "облягаю",
    "притален",
    "slim",
    "скіні",
    "skinny",
    "по фігурі",
    "корсет",
    "боді",
  ],
  straight: ["прям", "straight", "regular"],
  oversized: [
    "оверсайз",
    "oversize",
    "вільн",
    "мішкуват",
    "широк",
    "баггі",
    "relaxed",
  ],
};

const OCCASION_WORDS: Readonly<Record<string, readonly string[]>> = {
  everyday: [
    "повсякден",
    "щодень",
    "базов",
    "футболк",
    "джинс",
    "світшот",
    "худі",
    "кежуал",
  ],
  office: [
    "офіс",
    "ділов",
    "класи",
    "сорочк",
    "блуз",
    "жакет",
    "піджак",
    "брюк",
    "костюм",
  ],
  date: ["побачен", "романт", "мереж", "корсет"],
  party: ["вечірн", "свят", "коктейл", "паєтк", "атлас", "сатин"],
  travel: [
    "подорож",
    "зручн",
    "льон",
    "лляна",
    "лляний",
    "лляне",
    "шорт",
    "сарафан",
    "вітрівк",
  ],
};

/** Upper body / one piece → «Верх» sizes; lower body → «Низ». */
const LOWER_CATEGORIES: ReadonlySet<string> = new Set([
  "trousers",
  "skirts",
  "shorts",
]);

function textOf(card: RankableCard): string {
  const category =
    card.category !== undefined &&
    (categoryLabels as Record<string, string | undefined>)[card.category];
  return [card.name, card.description, card.material, category || ""]
    .join(" ")
    .toLocaleLowerCase("uk");
}

function hasWord(
  text: string,
  words: Readonly<Record<string, readonly string[]>>,
  chosen: readonly string[],
): boolean {
  return chosen.some((key) =>
    (words[key] ?? []).some((word) => text.includes(word)),
  );
}

/** The parts of a size key a chosen size may be: «XS/S» → XS, S; «W28/32» → 28, 32. */
function sizeParts(label: string): string[] {
  return sizeKey(label)
    .split(/[/-]/)
    .map((part) => part.replace(/^W(?=\d)/, ""))
    .filter((part) => part !== "");
}

/**
 * Does the card have one of the buyer's sizes in stock? null when it can't be told (the card
 * has no sizes, or the buyer chose none for this kind of clothes).
 */
export function hasBuyerSize(
  card: RankableCard,
  prefs: StylePreferences,
): boolean | null {
  const wanted = LOWER_CATEGORIES.has(card.category ?? "")
    ? prefs.bottomSizes
    : prefs.topSizes;
  if (
    wanted.length === 0 ||
    card.sizes === undefined ||
    card.sizes.length === 0
  )
    return null;
  const set = new Set(wanted);
  return card.sizes.some(
    (size) =>
      size.available && sizeParts(size.label).some((part) => set.has(part)),
  );
}

export interface StyleMatch {
  score: number;
  /** What counted for the card (positive and negative). */
  reasons: StyleReason[];
  /** «Під тебе»: a real match, not only a fitting price or size; never a «Не люблю» colour. */
  matched: boolean;
}

const NO_MATCH: StyleMatch = { score: 0, reasons: [], matched: false };

/** How well one card fits the preferences. */
export function styleMatch(
  card: RankableCard,
  prefs: StylePreferences,
  favouriteBrands: ReadonlySet<string> = new Set(prefs.brands),
  brandKeyOf: (name: string) => string = defaultBrandKey,
): StyleMatch {
  if (isEmptyStyle(prefs)) return NO_MATCH;
  const reasons: StyleReason[] = [];
  if (favouriteBrands.has(brandKeyOf(card.brandName))) reasons.push("brand");
  const liked = prefs.colors.filter(isColorKey) as ColorKey[];
  const disliked = prefs.dislikedColors.filter(isColorKey) as ColorKey[];
  if (liked.length > 0 && matchesColors(card, liked)) reasons.push("color");
  else if (disliked.length > 0 && matchesColors(card, disliked))
    reasons.push("dislikedColor");
  if (
    card.category !== undefined &&
    (prefs.categories as readonly string[]).includes(card.category)
  )
    reasons.push("category");
  const { budgetMinUah: min, budgetMaxUah: max } = prefs;
  if (min !== null || max !== null) {
    const inside =
      (min === null || card.priceUah >= min) &&
      (max === null || card.priceUah <= max);
    reasons.push(inside ? "inBudget" : "outOfBudget");
  }
  const size = hasBuyerSize(card, prefs);
  if (size === true) reasons.push("size");
  if (size === false) reasons.push("noSize");
  if (prefs.styles.length + prefs.fits.length + prefs.occasions.length > 0) {
    const text = textOf(card);
    if (hasWord(text, STYLE_WORDS, prefs.styles)) reasons.push("style");
    if (hasWord(text, FIT_WORDS, prefs.fits)) reasons.push("fit");
    if (hasWord(text, OCCASION_WORDS, prefs.occasions))
      reasons.push("occasion");
  }
  const score = reasons.reduce((sum, reason) => sum + WEIGHTS[reason], 0);
  const own = reasons.some(
    (reason) =>
      reason === "brand" ||
      reason === "color" ||
      reason === "category" ||
      reason === "style" ||
      reason === "fit" ||
      reason === "occasion",
  );
  return {
    score,
    reasons,
    matched:
      own && score >= MATCH_MIN_SCORE && !reasons.includes("dislikedColor"),
  };
}

function defaultBrandKey(name: string): string {
  return name
    .normalize("NFKC")
    .trim()
    .replace(/\s+/gu, " ")
    .toLocaleLowerCase("uk");
}

interface OrderOptions {
  /** The catalogue's brand identity (catalog.ts brandKey); the same as the preferences' keys. */
  brandKeyOf?: (name: string) => string;
  /** Every n-th place is diverse (default DIVERSE_EVERY). */
  diverseEvery?: number;
}

/**
 * The cards in the buyer's order: matching ones first (higher score first, the incoming order
 * among equals), every `diverseEvery`-th place a diverse card — one that does not match and is
 * not of a favourite brand, in the incoming order, «Не люблю» colours last. No card is dropped;
 * without preferences the order is unchanged (the same array).
 */
export function personalOrder<T extends RankableCard>(
  cards: readonly T[],
  prefs: StylePreferences,
  {
    brandKeyOf = defaultBrandKey,
    diverseEvery = DIVERSE_EVERY,
  }: OrderOptions = {},
): readonly T[] {
  if (isEmptyStyle(prefs) || cards.length < 2) return cards;
  const favourites = new Set(prefs.brands);
  const scored = cards.map((card, index) => {
    const match = styleMatch(card, prefs, favourites, brandKeyOf);
    return {
      card,
      index,
      score: match.score,
      diverse: !match.matched && !favourites.has(brandKeyOf(card.brandName)),
      disliked: match.reasons.includes("dislikedColor"),
    };
  });
  type Scored = (typeof scored)[number];
  const main = [...scored].sort(
    (a, b) => b.score - a.score || a.index - b.index,
  );
  const diverse = scored
    .filter((item) => item.diverse)
    .sort(
      (a, b) => Number(a.disliked) - Number(b.disliked) || a.index - b.index,
    );
  const used = new Set<number>();
  const result: Scored[] = [];

  /** The next unused card of a list. */
  function next(list: readonly Scored[]): Scored | undefined {
    return list.find((item) => !used.has(item.index));
  }

  while (result.length < scored.length) {
    const wantDiverse = (result.length + 1) % diverseEvery === 0;
    const item =
      (wantDiverse ? next(diverse) : next(main)) ??
      next(wantDiverse ? main : diverse) ??
      next(main);
    if (item === undefined) break;
    used.add(item.index);
    result.push(item);
  }
  return result.map((item) => item.card);
}
