/**
 * «Каталог» in the buyer header: what the menu offers and where each link goes. Pure data and
 * functions (no React), shared by the laptop panel and the phone sheet.
 *
 * Where the links go:
 * - a link with a search word («Пуховики» = outerwear + «пухов») → /search?gender=&category=&q=;
 *   the words are the stems of the season rules (features/feed/feedRules.ts);
 * - a whole category or group, a colour → «Категорії» (/categories?gender=&category=&color=),
 *   the filtered catalogue: /search needs a query of at least 2 letters, «Категорії» does not;
 * - «Свайпати …» and the looks → the swipe feed with the same filter parameters (/feed?gender=…).
 */
import type {
  CatalogCounts,
  ProductCategory,
  SectionCategories,
} from "../../api/types";
import { CATEGORY_KEYS } from "../categories";
import { BASE_COLORS, type BaseColorKey, type ColorKey } from "../colors";
import { CATEGORY_PARAM, COLOR_PARAM, GENDER_PARAM } from "../filterLinks";
import type { Section } from "../genders";
import { SORT_PARAM } from "../productSort";
import {
  COLLECTION_THEMES,
  SEASON_CLOTHES,
  type CollectionTheme,
  type Season,
} from "../../features/feed/feedRules";

/** The left column, top to bottom. */
export const CATALOG_SECTIONS = [
  "women",
  "men",
  "brands",
  "looks",
  "new",
  "season",
] as const;

export type CatalogSection = (typeof CATALOG_SECTIONS)[number];

/** «Категорії» (/categories): the catalogue filtered by the URL, no search word needed. */
export const CATEGORIES_PATH = "/categories";

/** «Новинки» everywhere: the newest first (shared/productSort.ts). */
export const NEWEST_SORT = "newest";

/** A link of the menu: a category, optionally narrowed by a search word. */
export interface CatalogItem {
  /** catalogMenuTexts.items[key]. */
  key: string;
  category: ProductCategory;
  /** A stem searched in the names («пухов» finds «Пуховик»); none = the whole category. */
  q?: string;
}

export interface CatalogGroup {
  /** catalogMenuTexts.groups[key]. */
  key: string;
  categories: readonly ProductCategory[];
  items: readonly CatalogItem[];
}

/** The groups of «Жіноче», «Чоловіче», «Новинки» and «Сезон», in this order. */
export const CATALOG_GROUPS: readonly CatalogGroup[] = [
  {
    key: "outer",
    categories: ["outerwear", "jackets"],
    items: [
      { key: "coats", category: "outerwear", q: "пальт" },
      { key: "puffers", category: "outerwear", q: "пухов" },
      { key: "trenches", category: "outerwear", q: "тренч" },
      { key: "blazers", category: "jackets", q: "жакет" },
    ],
  },
  {
    key: "top",
    categories: ["tops", "shirts", "knitwear"],
    items: [
      { key: "tees", category: "tops" },
      { key: "shirts", category: "shirts" },
      { key: "knitwear", category: "knitwear" },
    ],
  },
  {
    key: "bottom",
    categories: ["trousers", "skirts", "shorts"],
    items: [
      { key: "jeans", category: "trousers", q: "джинс" },
      { key: "trousers", category: "trousers", q: "штан" },
      { key: "skirts", category: "skirts" },
      { key: "shorts", category: "shorts" },
    ],
  },
  {
    key: "dresses",
    categories: ["dresses", "jumpsuits"],
    items: [
      { key: "dresses", category: "dresses" },
      { key: "jumpsuits", category: "jumpsuits" },
    ],
  },
  {
    key: "suits",
    categories: ["suits"],
    items: [{ key: "suits", category: "suits" }],
  },
  {
    key: "home",
    categories: ["home"],
    items: [{ key: "home", category: "home" }],
  },
];

/** «Популярне»: 8 quick searches per section (always with a word). */
export const POPULAR: Readonly<Record<Section, readonly CatalogItem[]>> = {
  women: [
    { key: "puffers", category: "outerwear", q: "пухов" },
    { key: "coats", category: "outerwear", q: "пальт" },
    { key: "sweaters", category: "knitwear", q: "светр" },
    { key: "cardigans", category: "knitwear", q: "кардиган" },
    { key: "jeans", category: "trousers", q: "джинс" },
    { key: "midiDresses", category: "dresses", q: "міді" },
    { key: "trenches", category: "outerwear", q: "тренч" },
    { key: "blazers", category: "jackets", q: "жакет" },
  ],
  men: [
    { key: "puffers", category: "outerwear", q: "пухов" },
    { key: "coats", category: "outerwear", q: "пальт" },
    { key: "sweaters", category: "knitwear", q: "светр" },
    { key: "hoodies", category: "knitwear", q: "худі" },
    { key: "jeans", category: "trousers", q: "джинс" },
    { key: "trousers", category: "trousers", q: "штан" },
    { key: "shirtsWord", category: "shirts", q: "сорочк" },
    { key: "tShirts", category: "tops", q: "футболк" },
  ],
};

/** The 9 colour circles under «Колір». */
export const MENU_COLORS: readonly BaseColorKey[] = BASE_COLORS;

/* ---------- Links ---------- */

interface LinkOptions {
  section?: Section | null;
  /** «Новинки»: the newest first. */
  newest?: boolean;
}

function query(
  entries: readonly (readonly [string, string])[],
  newest: boolean,
): string {
  const params = new URLSearchParams();
  for (const [name, value] of entries) params.append(name, value);
  if (newest) params.set(SORT_PARAM, NEWEST_SORT);
  return params.toString();
}

function sectionEntry(
  section: Section | null | undefined,
): (readonly [string, string])[] {
  return section ? [[GENDER_PARAM, section]] : [];
}

/** A category, or a category + word: «/search?gender=women&category=outerwear&q=пухов». */
export function itemHref(
  item: CatalogItem,
  { section = null, newest = false }: LinkOptions = {},
): string {
  const entries = [
    ...sectionEntry(section),
    [CATEGORY_PARAM, item.category] as const,
  ];
  if (item.q === undefined) {
    return `${CATEGORIES_PATH}?${query(entries, newest)}`;
  }
  return `/search?${query([...entries, ["q", item.q]], newest)}`;
}

/** A group heading: every category of the group in «Категорії». */
export function categoriesHref(
  categories: readonly ProductCategory[],
  { section = null, newest = false }: LinkOptions = {},
): string {
  return `${CATEGORIES_PATH}?${query(
    [
      ...sectionEntry(section),
      ...categories.map((c) => [CATEGORY_PARAM, c] as const),
    ],
    newest,
  )}`;
}

/** A colour circle: the section's things of that colour (with its shades). */
export function colorHref(color: ColorKey, section: Section | null): string {
  return `${CATEGORIES_PATH}?${query(
    [...sectionEntry(section), [COLOR_PARAM, color]],
    false,
  )}`;
}

/**
 * «Свайпати …»: the swipe feed with the same filters; «Свайпати новинки» (`newest`) adds
 * ?sort=newest, so the feed deals the newest cards first (FeedPage), not its usual mix.
 */
export function swipeHref(
  section: Section | null,
  categories: readonly ProductCategory[] = [],
  { newest = false }: { newest?: boolean } = {},
): string {
  const search = query(
    [
      ...sectionEntry(section),
      ...categories.map((c) => [CATEGORY_PARAM, c] as const),
    ],
    newest,
  );
  return search === "" ? "/feed" : `/feed?${search}`;
}

/**
 * A look («Образ на побачення»): the feed filtered by the theme's categories and colours (the
 * feed's ?collection= is a brand's collection, ADR-0020, so the theme travels as filters).
 */
export function lookHref(theme: CollectionTheme): string {
  const search = query(
    [
      ...theme.categories.map((c) => [CATEGORY_PARAM, c] as const),
      ...theme.colors.map((c) => [COLOR_PARAM, c] as const),
    ],
    false,
  );
  return search === "" ? "/feed" : `/feed?${search}`;
}

/* ---------- What is shown ---------- */

/** The counts of a section; without one (Новинки, Сезон) both sections added up. */
export function countsOf(
  counts: CatalogCounts | undefined,
  section: Section | null,
): Partial<Record<ProductCategory, number>> | null {
  if (counts === undefined) return null;
  if (section !== null) return counts[section];
  const sum: Partial<Record<ProductCategory, number>> = {};
  for (const key of CATEGORY_KEYS) {
    const n = (counts.women[key] ?? 0) + (counts.men[key] ?? 0);
    if (n > 0) sum[key] = n;
  }
  return sum;
}

/** The categories with things in a section; without one, those of either section. */
export function presentCategories(
  categories: SectionCategories,
  section: Section | null,
): ReadonlySet<ProductCategory> {
  if (section !== null) return new Set(categories[section]);
  return new Set([...categories.women, ...categories.men]);
}

export interface ShownGroup {
  group: CatalogGroup;
  /** The group's categories that have things. */
  categories: ProductCategory[];
  items: CatalogItem[];
  /** null while the counts load (the list is shown without numbers). */
  count: number | null;
}

/**
 * The groups to show: only categories with things (`present`), only groups with one of them;
 * `only` limits them further (the season's categories).
 */
export function shownGroups(
  present: ReadonlySet<ProductCategory>,
  counts: Partial<Record<ProductCategory, number>> | null,
  only: readonly ProductCategory[] | null = null,
): ShownGroup[] {
  const allowed = (category: ProductCategory) =>
    present.has(category) && (only === null || only.includes(category));
  return CATALOG_GROUPS.flatMap((group) => {
    const categories = group.categories.filter(allowed);
    if (categories.length === 0) return [];
    const items = group.items.filter((item) => allowed(item.category));
    const count =
      counts === null
        ? null
        : categories.reduce((sum, c) => sum + (counts[c] ?? 0), 0);
    return [{ group, categories, items, count }];
  });
}

/** «Популярне» of a section: only the links whose category has things. */
export function shownPopular(
  section: Section,
  present: ReadonlySet<ProductCategory>,
): CatalogItem[] {
  return POPULAR[section].filter((item) => present.has(item.category));
}

/** All things of a section (the «Свайпати» tile); null while the counts load. */
export function totalOf(
  counts: Partial<Record<ProductCategory, number>> | null,
  only: readonly ProductCategory[] | null = null,
): number | null {
  if (counts === null) return null;
  return CATEGORY_KEYS.filter((c) => only === null || only.includes(c)).reduce(
    (sum, c) => sum + (counts[c] ?? 0),
    0,
  );
}

/** The categories of the season (features/feed/feedRules.ts SEASON_CLOTHES). */
export function seasonCategories(season: Season): readonly ProductCategory[] {
  return SEASON_CLOTHES[season].categories;
}

/** The looks: every theme of the swipe feed's collections. */
export const LOOK_THEMES: readonly CollectionTheme[] = COLLECTION_THEMES;

/* ---------- Keyboard ---------- */

/** ↑ / ↓ between the sections (wrapping), Home / End; null for other keys. */
export function sectionAfterKey(
  current: CatalogSection,
  key: string,
): CatalogSection | null {
  const at = CATALOG_SECTIONS.indexOf(current);
  const last = CATALOG_SECTIONS.length - 1;
  switch (key) {
    case "ArrowDown":
      return CATALOG_SECTIONS[at === last ? 0 : at + 1]!;
    case "ArrowUp":
      return CATALOG_SECTIONS[at === 0 ? last : at - 1]!;
    case "Home":
      return CATALOG_SECTIONS[0];
    case "End":
      return CATALOG_SECTIONS[last]!;
    default:
      return null;
  }
}

/** How long the mouse must rest on a section before it opens (a diagonal move to the content passes others). */
export const HOVER_DELAY_MS = 120;

/** What closes the open menu: a key, or a pointer press inside or outside the menu. */
export type CloseTrigger =
  { kind: "key"; key: string } | { kind: "pointer"; inside: boolean };

/**
 * "focus": close and give the focus back to the button (Esc); "quiet": close and leave the focus
 * where the press put it (a click outside); null: stay open.
 */
export function closeOn(trigger: CloseTrigger): "focus" | "quiet" | null {
  if (trigger.kind === "key") return trigger.key === "Escape" ? "focus" : null;
  return trigger.inside ? null : "quiet";
}

/**
 * The hover delay: `enter` waits `delay` ms before choosing the section, a new `enter` or
 * `cancel` (the mouse left, a click chose) drops the waiting one.
 */
export function hoverIntent<T>(
  onSettle: (value: T) => void,
  delay = HOVER_DELAY_MS,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  return {
    enter(value: T) {
      cancel();
      timer = setTimeout(() => {
        timer = undefined;
        onSettle(value);
      }, delay);
    },
    cancel,
  };
}

/** The laptop layout: the wide panel from this width, the phone sheet under it. */
export const DESKTOP_QUERY = "(min-width: 1024px)";
