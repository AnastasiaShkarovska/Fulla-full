/**
 * The four seasons as a filter (?season=winter&season=summer): which season a card belongs to.
 * The rule (the same on the server, SeasonClothes.java; both sides are tested with
 * shared/seasons.examples.json) scores each season from several signs — the brand's own
 * season, the kind of item, the sleeves, the material — with the rules and weights of
 * shared/seasonRules.json (one file, commented in Ukrainian). A card may have several seasons.
 * The swipe feed's ranking by season and weather (features/feed/season.ts seasonalProfile) is
 * separate: the filter only narrows the deck.
 */
import type { ProductCategory } from "../api/types";
import type { Season } from "../features/feed/feedRules";
import seasonRulesJson from "./seasonRules.json";
import { SEASON_PARAM } from "./filterLinks";

/** The seasons in the year's order (the menu's tabs, the filter's checkboxes). */
export const SEASONS: readonly Season[] = [
  "WINTER",
  "SPRING",
  "SUMMER",
  "AUTUMN",
];

export { SEASON_PARAM };

/** A season in the URL: lower case («winter»). */
export function seasonParam(season: Season): string {
  return season.toLowerCase();
}

/** A value of ?season= as a season; null for anything else. */
export function seasonOfParam(value: string): Season | null {
  const upper = value.trim().toUpperCase();
  return SEASONS.find((season) => season === upper) ?? null;
}

/** The seasons of the URL: known ones only, in the year's order, without repeats. */
export function seasonsInUrl(params: URLSearchParams): Season[] {
  const chosen = new Set(
    params
      .getAll(SEASON_PARAM)
      .map(seasonOfParam)
      .filter((season): season is Season => season !== null),
  );
  return SEASONS.filter((season) => chosen.has(season));
}

/** What the season is decided from: the name, the category, the composition and the description. */
export type SeasonCard = {
  name: string;
  category?: ProductCategory;
  material?: string;
  description?: string;
};

type Field = "name" | "category" | "material" | "description";
type Points = Partial<Record<Season, number>>;

interface SeasonRule {
  коментар?: string;
  fields: Field[];
  words?: string[];
  categories?: string[];
  points: Points;
  summerStop?: boolean;
}

interface SeasonRules {
  threshold: number;
  fallback: Season[];
  brandSeason: {
    labels: string[];
    words: Record<string, Season[]>;
    collectionCodes: Record<string, Points | string>;
  };
  rules: SeasonRule[];
}

/** The rules and weights: shared/seasonRules.json (the server reads the same file). */
export const SEASON_RULES = seasonRulesJson as unknown as SeasonRules;

const LETTER = "\\p{L}\\p{N}'";

/** Lower case, one apostrophe: «В’язаний» → «в'язаний». */
function normalized(text: string | undefined): string {
  return (text ?? "").toLocaleLowerCase("uk").replace(/[’ʼ`]/g, "'");
}

/** A rule word as a regex: only at the start of a word; «*» = any letters; «!» at the end = the word ends. */
function wordPattern(word: string): RegExp {
  const whole = word.endsWith("!");
  const body = normalized(whole ? word.slice(0, -1) : word)
    .split("*")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join(`[${LETTER}]*`);
  const end = whole ? `(?![${LETTER}])` : "";
  return new RegExp(`(?<![${LETTER}])${body}${end}`, "u");
}

const compiled = SEASON_RULES.rules.map((rule) => ({
  ...rule,
  patterns: (rule.words ?? []).map(wordPattern),
}));

const brandLine = new RegExp(
  `^\\s*(?:${SEASON_RULES.brandSeason.labels.map(normalized).join("|")})\\s*:\\s*(.+)$`,
  "gmu",
);
const brandWords = Object.entries(SEASON_RULES.brandSeason.words).map(
  ([word, seasons]) => ({ pattern: wordPattern(word), seasons }),
);
const collectionCode = /(?<![\p{L}\p{N}])(fw|aw|ss)\s*'?\d{0,4}(?![\p{L}])/u;

/** How a card scored: the points of each season, the brand's own seasons, a summer stop sign. */
export interface SeasonScore {
  points: Record<Season, number>;
  brand: Season[];
  summerStop: boolean;
  /** The comments of the rules that matched, in the file's order: why the card got its points. */
  matched: string[];
}

export function seasonScore(card: SeasonCard): SeasonScore {
  const points: Record<Season, number> = {
    WINTER: 0,
    SPRING: 0,
    SUMMER: 0,
    AUTUMN: 0,
  };
  const add = (more: Points) => {
    for (const season of SEASONS) points[season] += more[season] ?? 0;
  };
  const texts: Record<Field, string> = {
    name: normalized(card.name),
    category: card.category ?? "other",
    material: normalized(card.material),
    description: normalized(card.description),
  };
  // The brand's season: «Пора року: Осінь» guarantees autumn; «Сезон: FW24» is a hint only.
  const brand = new Set<Season>();
  for (const line of texts.description.matchAll(brandLine)) {
    const value = line[1] ?? "";
    for (const { pattern, seasons } of brandWords) {
      if (pattern.test(value)) seasons.forEach((season) => brand.add(season));
    }
    const code = collectionCode.exec(value)?.[1];
    const hint = code
      ? SEASON_RULES.brandSeason.collectionCodes[code]
      : undefined;
    if (hint && typeof hint === "object") add(hint);
  }
  let summerStop = false;
  const matched: string[] = [];
  for (const rule of compiled) {
    const hit = rule.fields.some((field) =>
      field === "category"
        ? (rule.categories ?? []).includes(texts.category)
        : rule.patterns.some((pattern) => pattern.test(texts[field])),
    );
    if (!hit) continue;
    add(rule.points);
    matched.push(rule.коментар ?? "");
    if (rule.summerStop === true) summerStop = true;
  }
  return {
    points,
    brand: SEASONS.filter((s) => brand.has(s)),
    summerStop,
    matched,
  };
}

/**
 * Every season of a card (shared/seasonRules.json): the brand's own seasons, and each season whose
 * points reach the threshold — winter only without a summer stop sign; none at all → the fallback.
 */
export function seasonsOf(card: SeasonCard): Season[] {
  const { points, brand, summerStop } = seasonScore(card);
  const own = SEASONS.filter(
    (season) =>
      brand.includes(season) ||
      (points[season] >= SEASON_RULES.threshold &&
        (season !== "WINTER" || !summerStop)),
  );
  return own.length > 0
    ? own
    : SEASONS.filter((s) => SEASON_RULES.fallback.includes(s));
}

/** Does the card belong to one of `seasons` (OR)? No seasons: every card does. */
export function inSeasons(
  card: SeasonCard,
  seasons: readonly Season[],
): boolean {
  if (seasons.length === 0) return true;
  const own = seasonsOf(card);
  return seasons.some((season) => own.includes(season));
}

/** How many cards belong to each season (a card counts in each of its seasons). */
export function seasonCounts(
  cards: readonly SeasonCard[],
): Record<Season, number> {
  const counts: Record<Season, number> = {
    WINTER: 0,
    SPRING: 0,
    SUMMER: 0,
    AUTUMN: 0,
  };
  for (const card of cards) {
    for (const season of seasonsOf(card)) counts[season] += 1;
  }
  return counts;
}

/** One checkbox of «Сезон»: the season and its cards under the other filters. */
export interface SeasonOption {
  key: Season;
  count: number;
}
