/**
 * Every number of the swipe-feed ranking (ADR-0031) in one place. The backend has its own copy
 * of the few it needs (ua.fulla.feed.FeedRules: the weather thresholds, the popularity window,
 * the caches); the ADR lists both and they must stay equal.
 *
 * The older rules keep their constants where they were: brandAffinity.ts (DECAY, the like/skip
 * steps, the weight clamp, MAX_IN_A_ROW = 2) and shared/style/styleRanking.ts (WEIGHTS of
 * «Персональна стрічка»).
 */
import type { ProductCategory } from "../../api/types";

export const FEED_RULES = {
  /* ---------- 1. Fair visibility of brands ---------- */
  /** The deck is drawn in windows of this many cards. */
  windowSize: 20,
  /** One brand never takes more than this share of a window (while other brands have cards). */
  maxBrandShare: 0.3,
  /** Every brand with cards under the current filters gets at least this many places per window. */
  minPerBrand: 1,
  /**
   * Only this many windows are drawn ahead (the deck is drawn again after every decision); the
   * cards after them follow by weight. Keeps a swipe fast with thousands of cards.
   */
  windowsAhead: 5,

  /* ---------- 2. Exploration and exploitation ---------- */
  /** Share of a window drawn for exploration (unseen / little-seen brands, colours, categories). */
  exploreShare: 0.25,
  /** The share while the buyer has made fewer than `warmUpSwipes` decisions. */
  exploreShareWarmUp: 0.5,
  warmUpSwipes: 15,
  /** A brand / colour / category seen fewer times than this still counts as «little seen». */
  littleSeen: 3,
  /** Multiplier of the style score of «Персональна стрічка» in a card's weight: 1 + score × this. */
  styleScoreFactor: 0.15,
  /** The style part of a weight never goes below this (a «Не люблю» colour still comes up). */
  minStyleFactor: 0.3,

  /* ---------- 3. No repeats ---------- */
  /** A liked or skipped product stays out of the feed this many days. */
  repeatAfterDays: 14,
  /** After «Не сьогодні», cards of the same brand + category + colour get this factor… */
  similarSkipFactor: 0.35,
  /** …for the next this many cards (decisions). */
  similarSkipCards: 30,
  /** One model (in any colour) at most once in this many cards. */
  modelSpacing: 20,

  /* ---------- 4. Season and weather ---------- */
  /** Factor of a card in a category of the current season. */
  seasonBoost: 1.3,
  /** Factor of a card that fits the weather (cold / hot / rain), on top of the season. */
  weatherBoost: 1.4,
  /** The server's thresholds, °C (FeedRules.java): below = cold, above = hot. */
  coldBelowC: 5,
  hotAboveC: 22,

  /* ---------- 5. New arrivals ---------- */
  /** Published fewer than this many days ago = «Новинка». */
  newForDays: 7,
  /** The boost on the day of publishing; it falls linearly to ×1 on day `newForDays`. */
  newMaxBoost: 1.5,

  /* ---------- 6. Popular now ---------- */
  /** The popularity window of the server, hours (likes = favourite adds + swipes right). */
  popularWindowHours: 24,
  /** The most popular card gets this factor; the others in proportion, never more. */
  popularMaxBoost: 1.5,
  /** «Популярне» on the cards in this top share of the liked ones. */
  popularTopShare: 0.1,

  /* ---------- 7. Fatigue ---------- */
  /** After this many «Не сьогодні» in a row the next card is a surprise. */
  surpriseAfterSkips: 10,

  /* ---------- 8. Collections ---------- */
  /** A collection card about every this many cards. */
  collectionEvery: 25,
  /**
   * A collection is one outfit (feedCollections.ts): «верх + низ (+ накидка)» or «сукня +
   * накидка», so 2–3 things; none with fewer than `collectionMin`.
   */
  collectionMin: 2,
  collectionMax: 3,
  /** How many of the theme's best things are tried as the outfit's first one. */
  collectionAnchors: 12,
} as const;

export type Season = "WINTER" | "SPRING" | "SUMMER" | "AUTUMN";

/** Ukraine: December–February winter, March–May spring, June–August summer, the rest autumn. */
export const SEASON_BY_MONTH: readonly Season[] = [
  "WINTER", // January
  "WINTER",
  "SPRING",
  "SPRING",
  "SPRING",
  "SUMMER",
  "SUMMER",
  "SUMMER",
  "AUTUMN",
  "AUTUMN",
  "AUTUMN",
  "WINTER", // December
];

/** A group of clothes: whole categories, and words in the name for finer kinds (худі, тренч…). */
export interface ClothesGroup {
  categories: readonly ProductCategory[];
  /** Lower-case stems, Ukrainian and English, searched in the card's name. */
  words: readonly string[];
}

/** What goes up in each season (п. 4). */
export const SEASON_CLOTHES: Readonly<Record<Season, ClothesGroup>> = {
  WINTER: {
    categories: ["outerwear", "knitwear"],
    words: [
      "пухов",
      "пальт",
      "светр",
      "худі",
      "утеплен",
      "флі",
      "термо",
      "в'язан",
      "вовн",
      "puffer",
      "coat",
      "sweater",
      "hoodie",
    ],
  },
  SPRING: {
    categories: ["jackets"],
    words: [
      "тренч",
      "жакет",
      "кардиган",
      "джинс",
      "trench",
      "cardigan",
      "jeans",
    ],
  },
  SUMMER: {
    categories: ["dresses", "shorts", "tops", "shirts"],
    words: ["сукн", "шорт", "футболк", "сорочк", "сарафан", "льон", "лляна"],
  },
  AUTUMN: {
    categories: ["jackets"],
    words: [
      "тренч",
      "жакет",
      "кардиган",
      "джинс",
      "trench",
      "cardigan",
      "jeans",
    ],
  },
};

/** What goes up in cold, hot and rainy weather (п. 4). */
export const WEATHER_CLOTHES: Readonly<
  Record<"COLD" | "HOT" | "RAIN", ClothesGroup>
> = {
  COLD: SEASON_CLOTHES.WINTER,
  HOT: SEASON_CLOTHES.SUMMER,
  RAIN: {
    categories: ["outerwear", "jackets"],
    words: [
      "тренч",
      "плащ",
      "вітрівк",
      "дощовик",
      "парк",
      "trench",
      "raincoat",
    ],
  },
};

/** The collections of п. 8: a title and what its products are picked by. */
export interface CollectionTheme {
  key: string;
  /** Seasons it is offered in; empty = all year. */
  seasons: readonly Season[];
  categories: readonly ProductCategory[];
  /** Colour keys of shared/colors.ts; empty = any colour. */
  colors: readonly string[];
  /** Words in the name that also qualify a product (an alternative to the categories). */
  words: readonly string[];
}

export const COLLECTION_THEMES: readonly CollectionTheme[] = [
  {
    key: "date",
    seasons: [],
    categories: ["dresses", "skirts", "tops"],
    colors: [],
    words: ["мереж", "атлас", "сатин", "корсет", "сукн"],
  },
  {
    key: "beige",
    seasons: [],
    categories: [],
    colors: ["beige", "milky", "cream"],
    words: [],
  },
  {
    key: "office",
    seasons: [],
    categories: ["shirts", "suits", "trousers", "jackets"],
    colors: [],
    words: ["жакет", "піджак", "сорочк", "брюк", "блуз"],
  },
  {
    key: "warm",
    seasons: ["WINTER", "AUTUMN"],
    categories: ["outerwear", "knitwear"],
    colors: [],
    words: ["пухов", "пальт", "светр", "худі", "кардиган"],
  },
];

/** Why a card is in the feed, shown over it (п. 9); messages.uk.ts has the texts. */
export type CardReason = "forYou" | "new" | "popular" | "cold" | "newBrand";
