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
  /*
   * «Новинка» itself is the server's rule (ADR-0036: first published within the last 14 days,
   * `isNew` / `newUntil` on every card); the feed only boosts such cards.
   */
  /** The boost on the day of the first publication; it falls linearly to ×1 at `newUntil`. */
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
      "плащ",
      "вітрівк",
      "бомбер",
      "косух",
      "жакет",
      "піджак",
      "кардиган",
      "джинс",
      "легк",
      "trench",
      "bomber",
      "cardigan",
      "jeans",
    ],
  },
  SUMMER: {
    categories: ["dresses", "shorts", "tops", "shirts"],
    words: [
      "сукн",
      "шорт",
      "футболк",
      "сорочк",
      "сарафан",
      "льон",
      "лляна",
      "лляні",
      "лляний",
      "сандал",
      "босоніжк",
      "купальн",
      "панам",
      "легк",
      "linen",
      "shorts",
      "sandal",
    ],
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

/**
 * The looks («Образи», ADR-0031 п. 8): a title (feedRankingTexts.collections) and what its
 * products are picked by. Which are shown, in what order and with which cover is
 * features/looks/rotation.ts (every 3 days, the same for everyone).
 */
export interface CollectionTheme {
  key: string;
  /** Seasons it is offered in; empty = all year. */
  seasons: readonly Season[];
  categories: readonly ProductCategory[];
  /** Colour keys of shared/colors.ts; empty = any colour. */
  colors: readonly string[];
  /** Words in the name that also qualify a product (an alternative to the categories). */
  words: readonly string[];
  /**
   * A holiday look: shown only from `from` to `to` (inclusive, "MM-DD", UTC; `to` before `from`
   * crosses the new year). Left out: any date of its seasons.
   */
  dates?: { from: string; to: string };
}

export const COLLECTION_THEMES: readonly CollectionTheme[] = [
  /* ---- Всі сезони ---- */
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
    colors: ["beige", "milky", "cream", "sand"],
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
    key: "allBlack",
    seasons: [],
    categories: [],
    colors: ["black"],
    words: [],
  },
  {
    key: "minimal",
    seasons: [],
    categories: ["tops", "shirts", "trousers", "knitwear", "dresses"],
    colors: ["white", "gray", "beige", "milky", "cream"],
    words: [],
  },
  {
    key: "cityWeekend",
    seasons: [],
    categories: ["tops", "trousers", "jackets"],
    colors: [],
    words: ["худі", "світшот", "джинс", "кед", "сумк"],
  },
  {
    key: "denim",
    seasons: [],
    categories: [],
    colors: [],
    words: ["денім", "деним", "джинс", "denim", "jeans"],
  },
  {
    key: "monochrome",
    seasons: [],
    categories: ["suits", "jumpsuits"],
    colors: [],
    words: ["костюм", "комплект", "двійк"],
  },
  {
    key: "everyday",
    seasons: [],
    categories: ["tops", "trousers", "knitwear"],
    colors: [],
    words: ["футболк", "базов", "лонгслів"],
  },
  {
    key: "evening",
    seasons: [],
    categories: [],
    colors: [],
    words: ["вечірн", "атлас", "сатин", "шовк", "паєтк", "оксамит", "корсет"],
  },
  {
    key: "smartCasual",
    seasons: [],
    categories: ["jackets", "shirts"],
    colors: [],
    words: ["піджак", "жакет", "поло", "чинос", "кардиган"],
  },
  {
    key: "study",
    seasons: [],
    categories: ["knitwear", "trousers"],
    colors: [],
    words: ["худі", "світшот", "джинс", "сорочк", "футболк"],
  },
  /* ---- Зима ---- */
  {
    key: "warm",
    seasons: ["WINTER"],
    categories: ["outerwear", "knitwear"],
    colors: [],
    words: ["пухов", "пальт", "светр", "худі", "кардиган"],
  },
  {
    key: "winterWalk",
    seasons: ["WINTER"],
    categories: ["outerwear"],
    colors: [],
    words: ["пухов", "парк", "шарф", "шапк", "термо"],
  },
  {
    key: "cozy",
    seasons: ["WINTER"],
    categories: ["knitwear"],
    colors: [],
    words: ["светр", "кардиган", "в'язан", "вʼязан", "вязан", "вовн"],
  },
  /* ---- Весна ---- */
  {
    key: "trench",
    seasons: ["SPRING"],
    categories: [],
    colors: [],
    words: ["тренч", "плащ", "trench"],
  },
  {
    key: "pastel",
    seasons: ["SPRING"],
    categories: [],
    colors: ["powder", "lavender", "mint", "light-blue", "cream"],
    words: [],
  },
  {
    key: "firstWarm",
    seasons: ["SPRING"],
    categories: ["dresses", "skirts", "shirts", "tops"],
    colors: [],
    words: ["легк", "бавовн"],
  },
  /* ---- Літо ---- */
  {
    key: "linen",
    seasons: ["SUMMER"],
    categories: [],
    colors: [],
    words: ["льон", "лляна", "лляний", "лляні", "лляне", "linen"],
  },
  {
    key: "vacation",
    seasons: ["SUMMER"],
    categories: ["shorts", "dresses"],
    colors: [],
    words: ["сарафан", "пляж", "купальн", "панам"],
  },
  {
    key: "summerNight",
    seasons: ["SUMMER"],
    categories: [],
    colors: [],
    words: ["сукн", "топ", "атлас", "шовк", "сатин"],
  },
  /* ---- Осінь ---- */
  {
    key: "layers",
    seasons: ["AUTUMN"],
    categories: ["knitwear", "jackets"],
    colors: [],
    words: ["кардиган", "жилет", "водолазк", "сорочк"],
  },
  {
    key: "autumnTones",
    seasons: ["AUTUMN"],
    categories: [],
    colors: ["brown", "olive", "burgundy"],
    words: [],
  },
  {
    key: "rainy",
    seasons: ["AUTUMN"],
    categories: [],
    colors: [],
    words: ["тренч", "плащ", "дощов", "вітрівк", "парк", "гумов"],
  },
  /* ---- Свята: лише у свої дати (UTC) ---- */
  {
    key: "newYear",
    seasons: [],
    categories: ["dresses"],
    colors: [],
    words: ["паєтк", "блиск", "оксамит", "атлас", "сатин", "вечірн"],
    dates: { from: "12-01", to: "01-01" },
  },
  {
    key: "valentine",
    seasons: [],
    categories: [],
    colors: ["red", "pink", "burgundy", "powder"],
    words: [],
    dates: { from: "02-01", to: "02-14" },
  },
];

/** Why a card is in the feed, shown over it (п. 9); messages.uk.ts has the texts. */
export type CardReason = "forYou" | "new" | "popular" | "cold" | "newBrand";
