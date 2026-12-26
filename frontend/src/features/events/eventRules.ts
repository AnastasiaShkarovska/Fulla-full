/**
 * «Одяг на подію» (/events): the events and which products of the catalogue go into each. Only
 * the category, the words of the name and the colour are used, so nothing is picked by hand and
 * a new product comes in by itself. To change a selection, change EVENTS below; the texts are
 * eventsTexts (shared/messages.uk.ts, messages.en.ts). Pure functions.
 */
import type { FeedCard, ProductCategory } from "../../api/types";
import { categoryOf } from "../../shared/categories";
import { cardColorKeys, type ColorKey } from "../../shared/colors";
import { inSection, type Section } from "../../shared/genders";
import type { CollectionTheme } from "../feed/feedRules";
import { outfitAround, slotOf } from "../looks/outfit";
import { hasWord } from "./words";
import { cardShades, type ShadeKey } from "./eventShades";
import { inDates, period, seededShuffle } from "../looks/rotation";

export const EVENT_KEYS = [
  "wedding",
  "newYear",
  "birthday",
  "travel",
  "vacation",
  "graduation",
  "interview",
] as const;
export type EventKey = (typeof EVENT_KEYS)[number];

export type EventGroupKey =
  | "dresses"
  | "suits"
  | "shirts"
  | "jackets"
  | "shine"
  | "tops"
  | "skirts"
  | "cozy"
  | "trousers"
  | "outer"
  | "linen"
  | "shorts"
  | "menJackets"
  | "menShirts"
  | "menTrousers";

/** A row of an event: products of `categories` whose name has one of `words`. */
export interface EventGroup {
  key: EventGroupKey;
  /** Empty = any category (but never home clothes). */
  categories: readonly ProductCategory[];
  /** Beginnings of words of the name; left out = any name. */
  words?: readonly string[];
  /** Beginnings of words that keep a product out. */
  without?: readonly string[];
  /** Only things marked as men's. */
  men?: true;
  /** A product whose first (main) colour is one of these is kept out. */
  withoutColors?: readonly ColorKey[];
}

export interface EventRule {
  key: EventKey;
  groups: readonly EventGroup[];
  /** «Кольорова гама» on its page: a dress code by colour (eventShades.ts). */
  palette?: true;
  /** The rows of the two photos on /events; left out = the first rows. */
  covers?: readonly EventGroupKey[];
  /** When it is close: the first on the page («MM-DD», both days included). */
  dates?: { from: string; to: string };
}

/*
 * Every word is a beginning of a word in the name (or a phrase): «топ» is not in «стоп», «панам»
 * is not in «клапанами». Checked on the real catalogue of December 2026.
 */
const SPORTY = [
  "спорт",
  "худі",
  "світшот",
  "футболк",
  "джогер",
  "легінс",
  "лосин",
  "толстовк",
  "фліс",
  "капюшон",
  "блискавк",
  "блискавц",
  "hoodie",
  "sport",
  "bali",
];
const DENIM = ["джинс", "денім", "denim", "jeans"];
const KNITTED = ["в'яз", "вяз", "трикотаж", "гольф", "светр"];
const LINEN = ["льон", "льнян", "ллян", "linen"];
/** Not for a celebration: sport, knitwear, denim, logos; and the bride's own dress. */
const NOT_FESTIVE = [...SPORTY, ...KNITTED, ...DENIM, "лого", "bride"];
/** A suit or a jacket for a celebration or work. */
const NOT_SMART = [
  ...NOT_FESTIVE,
  "поло",
  "майк",
  "безрукавк",
  "манишк",
  "стьобан",
  "стеган",
  "бомбер",
];
/** Shirts for work and for a guest. */
const NOT_SMART_SHIRT = [...DENIM, "фланел", "картат", "в клітинку", "прозор"];
const WHITE_NAMES = ["біл", "молочн", "айворі", "вершков", "ivory", "white"];
const WHITE: readonly ColorKey[] = ["white", "milky", "cream"];

export const EVENTS: readonly EventRule[] = [
  {
    key: "wedding",
    palette: true,
    covers: ["dresses", "menJackets"],
    groups: [
      {
        key: "dresses",
        categories: ["dresses"],
        // White is the bride's (eventsTexts.events.wedding.tip says so). Some brands give the
        // colour only in the name.
        without: [...NOT_FESTIVE, ...WHITE_NAMES],
        withoutColors: WHITE,
      },
      {
        key: "suits",
        categories: ["suits", "jumpsuits"],
        without: [...NOT_SMART, ...WHITE_NAMES],
        withoutColors: WHITE,
      },
      {
        key: "menJackets",
        men: true,
        categories: ["jackets", "suits"],
        without: NOT_SMART,
      },
      {
        key: "menShirts",
        men: true,
        // A vyshyvanka has no category of its own («other»).
        categories: ["shirts", "other"],
        words: ["сорочк", "вишиванк"],
        without: DENIM,
      },
      {
        key: "menTrousers",
        men: true,
        categories: ["trousers"],
        without: [...SPORTY, ...KNITTED, ...DENIM, "карго"],
      },
      { key: "jackets", categories: ["jackets"], without: NOT_SMART },
      { key: "shirts", categories: ["shirts"], without: NOT_SMART_SHIRT },
    ],
  },
  {
    key: "newYear",
    dates: { from: "12-01", to: "01-07" },
    groups: [
      {
        key: "shine",
        categories: [],
        words: [
          "паєтк",
          "блискіт",
          "блискуч",
          "мерехт",
          "оксамит",
          "велюр",
          "люрекс",
          "металік",
          "атлас",
          "сатин",
          "шовк",
          "sequin",
        ],
        without: [...SPORTY, "bride"],
      },
      {
        key: "dresses",
        categories: ["dresses"],
        without: [...NOT_FESTIVE, ...LINEN, "сарафан"],
      },
      {
        key: "suits",
        categories: ["suits", "jumpsuits", "jackets"],
        without: [...NOT_SMART, ...LINEN],
      },
      {
        key: "tops",
        categories: ["tops", "shirts"],
        words: ["корсет", "мереж", "блуз", "боді"],
        without: [...NOT_FESTIVE, "бавовн", "базов", "офісн"],
      },
    ],
  },
  {
    key: "birthday",
    groups: [
      { key: "dresses", categories: ["dresses"], without: NOT_FESTIVE },
      {
        key: "tops",
        categories: ["tops", "shirts"],
        words: ["корсет", "мереж", "топ", "боді", "блуз", "сорочк"],
        without: NOT_FESTIVE,
      },
      {
        key: "skirts",
        categories: ["skirts"],
        without: [...SPORTY, ...KNITTED],
      },
      { key: "jackets", categories: ["jackets"], without: NOT_SMART },
    ],
  },
  {
    key: "travel",
    groups: [
      { key: "cozy", categories: ["knitwear"] },
      {
        key: "trousers",
        categories: ["trousers"],
        words: ["джинс", "джогер", "карго", "легінс", "спорт", "широк"],
      },
      {
        key: "tops",
        categories: ["tops"],
        words: ["футболк", "лонгслів", "поло", "майк"],
      },
      {
        key: "outer",
        categories: ["outerwear"],
        without: ["шуб", "кожух", "дублянк"],
      },
    ],
  },
  {
    key: "vacation",
    dates: { from: "06-01", to: "08-31" },
    groups: [
      {
        key: "linen",
        categories: [],
        words: [...LINEN, "муслін", "пляж", "купальн", "панам"],
        without: ["пальт"],
      },
      {
        key: "dresses",
        categories: ["dresses"],
        without: [
          ...SPORTY,
          ...KNITTED,
          "оксамит",
          "вовн",
          "паєтк",
          "твід",
          "тепл",
          "утепл",
          "довгий рукав",
          "bride",
        ],
      },
      {
        key: "shorts",
        categories: ["shorts"],
        without: ["шкір", "екошкір", "еко-шкір", "блискіт", "твід", "вовн"],
      },
      {
        key: "tops",
        categories: ["tops"],
        words: ["топ", "майк", "футболк"],
      },
    ],
  },
  {
    key: "graduation",
    dates: { from: "05-01", to: "05-31" },
    groups: [
      {
        key: "dresses",
        categories: ["dresses"],
        words: [
          "вечірн",
          "корсет",
          "атлас",
          "сатин",
          "шовк",
          "максі",
          "міді",
          "мереж",
          "паєтк",
          "блискіт",
          "фатин",
          "довг",
        ],
        without: [...NOT_FESTIVE, "довгий рукав"],
      },
      { key: "suits", categories: ["suits"], without: NOT_SMART },
      { key: "jackets", categories: ["jackets"], without: NOT_SMART },
      { key: "shirts", categories: ["shirts"], without: NOT_SMART_SHIRT },
    ],
  },
  {
    key: "interview",
    groups: [
      {
        key: "jackets",
        categories: ["jackets"],
        without: [
          ...NOT_SMART,
          "шкір",
          "екошкір",
          "еко-шкір",
          "екозамш",
          "блискіт",
          "вишит",
          "мереж",
          "квітк",
          "у чарівному",
          "дерево",
        ],
      },
      {
        key: "shirts",
        categories: ["shirts"],
        without: [
          ...NOT_SMART_SHIRT,
          "мереж",
          "принт",
          "вишит",
          "вишиван",
          "корсет",
          "екозамш",
          "рюш",
        ],
      },
      {
        key: "trousers",
        categories: ["trousers"],
        without: [
          ...SPORTY,
          ...KNITTED,
          ...DENIM,
          "карго",
          "softshell",
          "начіс",
          "начос",
          "принт",
          "вишив",
          "шкір",
          "екошкір",
          "еко-шкір",
          "лого",
        ],
      },
      {
        key: "suits",
        categories: ["suits"],
        without: [...NOT_SMART, "вечірн", "топ", "комплект"],
      },
    ],
  },
];

/** Never in an event, whatever its rows say. */
const NEVER = ["дитяч", "для хлопчик", "для дівчат", "піжам"];

/** An event is shown with at least this many things, a row with at least two. */
export const EVENT_MIN_ITEMS = 4;
export const GROUP_MIN_ITEMS = 2;
/** «Готовий образ»: at most this many, and only complete ones. */
export const OUTFITS_MAX = 5;
/** How many things are tried as the start of an outfit. */
const OUTFIT_ANCHORS = 16;

export function eventOf(key: string | undefined): EventRule | null {
  return EVENTS.find((event) => event.key === key) ?? null;
}

export function fitsGroup(card: FeedCard, group: EventGroup): boolean {
  const category = categoryOf(card);
  if (category === "home") return false;
  if (group.men && card.gender !== "MEN") return false;
  if (group.categories.length > 0 && !group.categories.includes(category))
    return false;
  const has = (stem: string) => hasWord(card.name, stem);
  if (group.words !== undefined && !group.words.some(has)) return false;
  if (NEVER.some(has) || group.without?.some(has)) return false;
  if (group.withoutColors !== undefined) {
    const main = cardColorKeys(card)[0];
    if (main !== undefined && group.withoutColors.includes(main)) return false;
  }
  return true;
}

/** The first thing of every brand, then the second of every brand…; the order inside is kept. */
export function mixBrands<T extends { brandName: string }>(
  cards: readonly T[],
): T[] {
  const byBrand = new Map<string, T[]>();
  for (const card of cards) {
    const list = byBrand.get(card.brandName);
    if (list === undefined) byBrand.set(card.brandName, [card]);
    else list.push(card);
  }
  const lists = [...byBrand.values()];
  const result: T[] = [];
  for (let i = 0; result.length < cards.length; i++) {
    for (const list of lists) {
      const card = list[i];
      if (card !== undefined) result.push(card);
    }
  }
  return result;
}

export interface EventSelection {
  event: EventRule;
  groups: { key: EventGroupKey; cards: FeedCard[] }[];
  /** Every thing of the groups, each once. */
  cards: FeedCard[];
}

/**
 * The things of an event: each only in the first row it fits, one colour of a model, brands
 * mixed. The order changes every 3 days like «Образи» and is the same for everyone.
 */
export function eventSelection(
  event: EventRule,
  cards: readonly FeedCard[],
  date: Date,
  section: Section | null = null,
): EventSelection {
  const models = new Set<string>();
  const byGroup = event.groups.map((): FeedCard[] => []);
  for (const card of cards) {
    if (card.photoUrl === "" || !inSection(card, section)) continue;
    const index = event.groups.findIndex((group) => fitsGroup(card, group));
    if (index === -1) continue;
    const model = card.modelKey ?? card.id;
    if (models.has(model)) continue;
    models.add(model);
    byGroup[index]!.push(card);
  }
  const groups = event.groups
    .map((group, index) => ({
      key: group.key,
      cards: mixBrands(
        seededShuffle(
          byGroup[index]!,
          `event:${event.key}:${group.key}:${period(date)}`,
        ),
      ),
    }))
    .filter((group) => group.cards.length >= GROUP_MIN_ITEMS);
  return { event, groups, cards: groups.flatMap((group) => group.cards) };
}

/** The events with enough things; those whose time it is now come first. */
export function eventSelections(
  cards: readonly FeedCard[],
  date: Date,
): EventSelection[] {
  const isNow = ({ event }: EventSelection) =>
    event.dates !== undefined && inDates(event, date);
  const shown = EVENTS.map((event) =>
    eventSelection(event, cards, date),
  ).filter((selection) => selection.cards.length >= EVENT_MIN_ITEMS);
  return [...shown.filter(isNow), ...shown.filter((item) => !isNow(item))];
}

/** What the buyer narrows an event to: one row, some shades; null = no narrowing. */
export interface EventFilter {
  group: EventGroupKey | null;
  shades: readonly ShadeKey[] | null;
}

/** The same things in the same order, only those the filter leaves; empty rows go. */
export function filterSelection(
  selection: EventSelection,
  { group, shades }: EventFilter,
): EventSelection {
  if (group === null && shades === null) return selection;
  const groups = selection.groups
    .filter((item) => group === null || item.key === group)
    .map((item) => ({
      key: item.key,
      cards:
        shades === null
          ? item.cards
          : item.cards.filter((card) =>
              cardShades(card).some((shade) => shades.includes(shade)),
            ),
    }))
    .filter((item) => item.cards.length > 0);
  return {
    event: selection.event,
    groups,
    cards: groups.flatMap((item) => item.cards),
  };
}

/** Any thing of the event may join: they are chosen already. */
function themeOf(event: EventRule): CollectionTheme {
  return {
    key: `event:${event.key}`,
    seasons: [],
    categories: [],
    colors: [],
    words: [],
  };
}

/**
 * «Готовий образ»: outfits around the things of `selection` (features/looks/outfit.ts), none
 * twice. The rest of an outfit comes from `pool` — everything of the event, so a green dress
 * gets a calm jacket also when only the greens are chosen.
 */
export function eventOutfits(
  selection: EventSelection,
  pool: readonly FeedCard[] = selection.cards,
): FeedCard[][] {
  const theme = themeOf(selection.event);
  // Around the things of every row in turn, so not every outfit starts with a dress.
  const anchors: FeedCard[] = [];
  for (let i = 0; i < OUTFIT_ANCHORS; i++) {
    for (const group of selection.groups) {
      const card = group.cards[i];
      if (card !== undefined && slotOf(card) !== null) anchors.push(card);
    }
  }
  const used = new Set<string>();
  const outfits: FeedCard[][] = [];
  for (const anchor of anchors.slice(0, OUTFIT_ANCHORS)) {
    if (outfits.length === OUTFITS_MAX) break;
    if (used.has(anchor.id)) continue;
    const free = pool.filter((card) => !used.has(card.id));
    const outfit = outfitAround(anchor, free, theme, () => 0);
    if (outfit === null) continue;
    outfits.push(outfit);
    for (const card of outfit) used.add(card.id);
  }
  return outfits;
}
