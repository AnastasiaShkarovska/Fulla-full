/**
 * «Каталог» in the buyer header: what the menu offers and where each link goes. Pure data and
 * functions (no React), shared by the laptop panel and the phone sheet.
 *
 * Where the links go:
 * - a link with a search word («Пуховики» = outerwear + «пухов») → /search?gender=&category=&q=;
 *   the words are the stems of the season rules (features/feed/feedRules.ts);
 * - a whole category or column, «Новинки» → «Категорії» (/categories?gender=&category=&sort=),
 *   the filtered catalogue: /search needs a query of at least 2 letters, «Категорії» does not;
 * - «Свайпати …» and the looks → the swipe feed with the same filter parameters (/feed?gender=…).
 */
import type {
  CatalogCounts,
  ProductCategory,
  SectionCategories,
} from "../../api/types";
import { CATEGORY_KEYS } from "../categories";
import {
  BRAND_PARAM,
  CATEGORY_PARAM,
  COLOR_PARAM,
  GENDER_PARAM,
} from "../filterLinks";
import type { Section } from "../genders";
import { NEW_PARAM } from "../newArrivals";
import type { DeckCard } from "../../features/feed/smartDeck";
import { fitsTheme } from "../../features/looks/outfit";
import {
  activeLooks,
  LOOK_PERIOD_DAYS,
  lookCover,
  seasonOfUtc,
} from "../../features/looks/rotation";
import {
  COLLECTION_THEMES,
  type CollectionTheme,
} from "../../features/feed/feedRules";

/** «Категорії» (/categories): the catalogue filtered by the URL, no search word needed. */
export const CATEGORIES_PATH = "/categories";

/**
 * «Новинки» everywhere: ?new=true — only the cards first published within the last 14 days
 * (ADR-0036, shared/newArrivals.ts); ?sort=newest is just an order.
 */
export { NEW_PARAM } from "../newArrivals";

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

/** The groups of «Жіноче» and «Чоловіче», in this order (folded into four columns below). */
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

/* ---------- Links ---------- */

interface LinkOptions {
  section?: Section | null;
  /** «Новинки» (ADR-0036): only the new arrivals, ?new=true. */
  newest?: boolean;
}

function query(
  entries: readonly (readonly [string, string])[],
  newest: boolean,
): string {
  const params = new URLSearchParams();
  for (const [name, value] of entries) params.append(name, value);
  if (newest) params.set(NEW_PARAM, "true");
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

/**
 * «Свайпати …»: the swipe feed with the same filters; «Свайпати новинки» (`newest`) adds
 * ?new=true, so the feed deals only the new arrivals, the newest first (FeedPage).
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
 * «Свайпати» on a brand's slide of the hero carousel: the swipe feed with that one brand
 * chosen, the same ?brand=<key> as the feed's filter panel («Фільтри · 1», removable there or
 * by «Бренд: … ×» over the card). `brandKey` is catalog.ts brandKey(name).
 */
export function swipeHrefForBrand(brandKey: string): string {
  return `/feed?${new URLSearchParams({ [BRAND_PARAM]: brandKey }).toString()}`;
}

/**
 * A look («Образ на побачення»): the feed filtered by the theme's categories and colours (the
 * feed's ?collection= is a brand's collection, ADR-0020, so the theme travels as filters). A
 * look picked by words only («Денім на денім», «Сезон тренчів») has no such filter: the search
 * for its first word.
 */
export function lookHref(theme: CollectionTheme): string {
  const firstWord = theme.words[0];
  if (
    theme.categories.length === 0 &&
    theme.colors.length === 0 &&
    firstWord !== undefined
  ) {
    return `/search?${new URLSearchParams({ q: firstWord }).toString()}`;
  }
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

/** The looks: every theme of the swipe feed's collections. */
export const LOOK_THEMES: readonly CollectionTheme[] = COLLECTION_THEMES;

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

/** The laptop layout: the wide panel from this width, the phone sheet under it. */
export const DESKTOP_QUERY = "(min-width: 1024px)";

/* ---------- The minimal menu: columns, the left links, «Образ тижня» ---------- */

/** The genders of the left column that switch the columns (on hover or focus, at once). */
export const MENU_GENDERS: readonly Section[] = ["women", "men"];

/** The four columns, left to right; «Сукні» also takes the suits. */
export const MENU_COLUMNS = ["outer", "top", "bottom", "dresses"] as const;
export type MenuColumnKey = (typeof MENU_COLUMNS)[number];

/** Which shown group goes into which column («Для дому» into none). */
const COLUMN_OF: Readonly<Record<string, MenuColumnKey | undefined>> = {
  outer: "outer",
  top: "top",
  bottom: "bottom",
  dresses: "dresses",
  suits: "dresses",
};

export interface MenuColumn {
  key: MenuColumnKey;
  categories: ProductCategory[];
  items: CatalogItem[];
  /** null while the counts load. */
  count: number | null;
}

/** The shown groups folded into the four columns, only those with things, in order. */
export function menuColumns(groups: readonly ShownGroup[]): MenuColumn[] {
  const columns = new Map<MenuColumnKey, MenuColumn>();
  for (const shown of groups) {
    const key = COLUMN_OF[shown.group.key];
    if (key === undefined) continue;
    const column = columns.get(key);
    if (column === undefined) {
      columns.set(key, {
        key,
        categories: [...shown.categories],
        items: [...shown.items],
        count: shown.count,
      });
    } else {
      column.categories.push(...shown.categories);
      column.items.push(...shown.items);
      column.count =
        column.count === null || shown.count === null
          ? null
          : column.count + shown.count;
    }
  }
  return MENU_COLUMNS.flatMap((key) => {
    const column = columns.get(key);
    return column === undefined ? [] : [column];
  });
}

/** «Новинки» of the left column: the new arrivals page (?new=true, ADR-0036). */
export const NEW_HREF = categoriesHref([], { newest: true });

/** A look changes every this many days, the same for everyone (features/looks/rotation.ts). */
export const WEEKLY_LOOK_DAYS = LOOK_PERIOD_DAYS;

/** The thing a look needs to know about a card. */
export type LookCard = DeckCard & { photoUrl: string; brandName: string };

export interface WeeklyLook {
  theme: CollectionTheme;
  /** The period's cover (rotation.ts lookCover): never the previous period's photo. */
  photo: string | null;
  /** How many things of the loaded catalogue fit it, from how many brands. */
  items: number;
  brands: number;
}

/**
 * «Образ тижня»: the first look of these 3 days in the rotation's order (rotation.ts
 * activeLooks: only looks with ≥ 3 things, the holiday ones in their dates, never the same
 * first look two periods in a row), with its cover. null when no look has enough things.
 */
export function weeklyLook<C extends LookCard>(
  cards: readonly C[],
  date: Date,
  themes: readonly CollectionTheme[] = LOOK_THEMES,
): WeeklyLook | null {
  const theme = activeLooks(date, seasonOfUtc(date), cards, themes)[0];
  if (theme === undefined) return null;
  const fitting = cards.filter((card) => fitsTheme(card, theme));
  return {
    theme,
    photo: lookCover(theme, date, cards)?.photoUrl ?? null,
    items: fitting.length,
    brands: new Set(fitting.map((card) => card.brandName)).size,
  };
}

/** ↑ / ↓ (round), Home / End between `count` items of the left column; null for other keys. */
export function indexAfterKey(
  current: number,
  count: number,
  key: string,
): number | null {
  const last = count - 1;
  switch (key) {
    case "ArrowDown":
      return current === last ? 0 : current + 1;
    case "ArrowUp":
      return current === 0 ? last : current - 1;
    case "Home":
      return 0;
    case "End":
      return last;
    default:
      return null;
  }
}
