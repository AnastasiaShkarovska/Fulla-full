import type { ProductSize } from "../api/types";

/**
 * Sizes of the imported cards (api.md §2.2): the one size spelling and sort order of the size
 * filter (features/catalog) and of the product card (shared/ProductCard, CatalogTile).
 */

/**
 * All the ways a «one size» item is written by the sources (compared lower-case, without spaces
 * and hyphens): One size, ONE SIZE, UN, Universal, БР, безрозмірний … are ONE size, «One size»,
 * so one circle of the filter finds every spelling. «ONE SIZE PLUS» is a size of its own.
 */
const ONE_SIZE_WORDS = new Set([
  "onesize",
  "os",
  "un",
  "universal",
  "універсальний",
  "універсальна",
  "універсальнийрозмір",
  "єдиний",
  "єдинийрозмір",
  "одинрозмір",
  "бр",
  "безрозмірний",
  "безрозмірна",
  "безрозміру",
]);
export const ONE_SIZE = "One size";
/** Letter sizes in their natural order (2XL = XXL, 3XL = XXXL). */
const LETTER_SIZES = [
  "XXXS",
  "XXS",
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "3XL",
  "4XL",
  "5XL",
  "6XL",
];
const LETTER_ALIASES: Record<string, string> = {
  "3XS": "XXXS",
  "2XS": "XXS",
  "2XL": "XXL",
  XXXL: "3XL",
  XXXXL: "4XL",
  XXXXXL: "5XL",
};
const NUMBER = /^\d+(?:[.,]\d+)?$/;

/**
 * The size as the filter knows it, also its value in ?size=: spaces trimmed and collapsed,
 * letters upper-cased (m → M), 2XL = XXL, every «one size» spelling → «One size». A composite
 * such as «XS/S» stays one size of its own (spaces around «/» removed).
 */
export function sizeKey(label: string): string {
  const text = label
    .trim()
    .replace(/\s+/g, " ")
    // «2XL\3XL» from a source is «2XL/3XL»: one spelling for the same composite; «S - M» = «S-M».
    .replace(/\s*[/\\]\s*/g, "/")
    .replace(/\s*-\s*/g, "-");
  if (text === "") return "";
  const compact = text.toLocaleLowerCase("uk").replace(/[\s-]/g, "");
  if (ONE_SIZE_WORDS.has(compact)) return ONE_SIZE;
  const upper = text.toLocaleUpperCase("uk");
  return upper
    .split(/([/-])/)
    .map((part) => LETTER_ALIASES[part] ?? part)
    .join("");
}

/** Where a single size goes: letters by LETTER_SIZES, numbers by value; null = neither. */
function partRank(part: string): { group: number; value: number } | null {
  const letter = LETTER_SIZES.indexOf(part);
  if (letter >= 0) return { group: 0, value: letter };
  if (NUMBER.test(part))
    return { group: 1, value: Number(part.replace(",", ".")) };
  return null;
}

/**
 * Sort order: letter sizes (XXS … 6XL), then composites and ranges (XS/S, S-L, XL-3XL …) by their
 * first part, then numbers ascending (26, 28, 42 …), then anything else by name, «One size» last.
 */
function sizeRank(key: string): [number, number, string] {
  if (key === ONE_SIZE) return [5, 0, key];
  const single = partRank(key);
  if (single?.group === 0) return [0, single.value, key];
  const parts = key.split(/[/-]/);
  if (parts.length > 1) {
    const ranks = parts.map((part) => partRank(LETTER_ALIASES[part] ?? part));
    const first = ranks[0];
    if (key.includes("/") || ranks.every((rank) => rank !== null)) {
      return [1, first ? first.group * 1000 + first.value : 9999, key];
    }
  }
  if (single?.group === 1) return [2, single.value, key];
  return [3, 0, key];
}

export function compareSizes(a: string, b: string): number {
  const [ga, va, ka] = sizeRank(a);
  const [gb, vb, kb] = sizeRank(b);
  return ga - gb || va - vb || ka.localeCompare(kb, "uk");
}

/* ---------- «Інші розміри» of the size filter, in groups ---------- */

/** The groups of «Інші розміри», in the order they are shown. */
export const EXTRA_SIZE_GROUPS = [
  "extended",
  "intermediate",
  "eu",
  "jeans",
  "kids",
  "universal",
  "other",
] as const;
export type ExtraSizeGroup = (typeof EXTRA_SIZE_GROUPS)[number];

/** The letter sizes outside XS…XXL: «Розширені». */
const EXTENDED_SIZES = ["XXXS", "XXS", "3XL", "4XL", "5XL", "6XL"];
/** EU sizes: even numbers in this range. */
const EU_MIN = 32;
const EU_MAX = 56;
/** Jeans waist (W): numbers in this range that are not EU sizes (so 32 is EU, 33 a waist). */
const JEANS_MIN = 23;
const JEANS_MAX = 33;
/** Children's height in cm: one number, or a range «80-86» whose first number is ≥ KIDS_RANGE_MIN. */
const KIDS_MIN = 62;
const KIDS_MAX = 176;
const KIDS_RANGE_MIN = 50;
/** «ONE SIZE PLUS», «Free size» … : universal sizes that are not «One size» itself. */
const UNIVERSAL_PREFIXES = ["onesize", "freesize", "універсальн", "безрозмір"];

/** A group and the position inside it (compared item by item); null = not this kind. */
type Placed = { group: ExtraSizeGroup; order: (number | string)[] };

function letterIndex(part: string): number {
  return LETTER_SIZES.indexOf(LETTER_ALIASES[part] ?? part);
}

/**
 * The group of one size key (sizeKey) of «Інші розміри» and its place inside the group. The
 * rules go top down, so a number that could be both is decided by the first range it is in.
 */
function placeExtraSize(key: string): Placed {
  const extended = EXTENDED_SIZES.indexOf(key);
  if (extended >= 0) return { group: "extended", order: [extended] };

  // «XS-S», «XS/S», «XL-3XL»: two letter sizes; «-» and «/» of the same pair side by side.
  const pair = /^([^/-]+)([/-])([^/-]+)$/.exec(key);
  if (pair) {
    const [, first = "", separator, second = ""] = pair;
    const a = letterIndex(first);
    const b = letterIndex(second);
    if (a >= 0 && b >= 0) {
      return {
        group: "intermediate",
        order: [a, b, separator === "-" ? 0 : 1],
      };
    }
    const from = Number(first);
    const to = Number(second);
    if (
      separator === "-" &&
      /^\d+$/.test(first) &&
      /^\d+$/.test(second) &&
      from >= KIDS_RANGE_MIN &&
      to > from &&
      to <= KIDS_MAX
    ) {
      return { group: "kids", order: [from, 1, to] };
    }
  }

  if (/^\d+$/.test(key)) {
    const n = Number(key);
    if (n % 2 === 0 && n >= EU_MIN && n <= EU_MAX) {
      return { group: "eu", order: [n] };
    }
    if (n >= JEANS_MIN && n <= JEANS_MAX) return { group: "jeans", order: [n] };
    if (n >= KIDS_MIN && n <= KIDS_MAX) return { group: "kids", order: [n, 0] };
  }

  if (key === ONE_SIZE) return { group: "universal", order: [0, ""] };
  const compact = key.toLocaleLowerCase("uk").replace(/[\s-]/g, "");
  if (UNIVERSAL_PREFIXES.some((prefix) => compact.startsWith(prefix))) {
    return { group: "universal", order: [1, compact] };
  }
  return { group: "other", order: [] };
}

function compareOrder(
  a: readonly (number | string)[],
  b: readonly (number | string)[],
): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i];
    const y = b[i];
    if (x === y) continue;
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (typeof x === "number" && typeof y === "number") return x - y;
    return String(x).localeCompare(String(y), "uk");
  }
  return 0;
}

/** The group of a size key of «Інші розміри» (see groupExtraSizes). */
export function extraSizeGroup(key: string): ExtraSizeGroup {
  return placeExtraSize(key).group;
}

/**
 * «Інші розміри» in groups, in the order of EXTRA_SIZE_GROUPS, empty groups left out:
 * Розширені (XXXS … 6XL), Проміжні (XS-S, XS/S, S/M … by the first size, «-» and «/» side by
 * side), EU (even 32–56), Джинси (W 23–33), Дитячі (62–176 cm and ranges such as 80-86, by the
 * first number), Універсальні (One size first, then ONE SIZE PLUS …), Інше (by compareSizes).
 * Options are matched by `key` (sizeKey); a pure function, so the filter only renders it.
 */
export function groupExtraSizes<T extends { key: string }>(
  options: readonly T[],
): { group: ExtraSizeGroup; options: T[] }[] {
  const placed = options.map((option) => ({
    option,
    place: placeExtraSize(option.key),
  }));
  return EXTRA_SIZE_GROUPS.map((group) => ({
    group,
    options: placed
      .filter(({ place }) => place.group === group)
      .sort(
        (a, b) =>
          compareOrder(a.place.order, b.place.order) ||
          (group === "other" ? compareSizes(a.option.key, b.option.key) : 0),
      )
      .map(({ option }) => option),
  })).filter(({ options: list }) => list.length > 0);
}

/** The card's sizes in the filter's order (sizeKey, compareSizes); labels stay as written. */
export function sortSizes(sizes: readonly ProductSize[]): ProductSize[] {
  return [...sizes].sort((a, b) =>
    compareSizes(sizeKey(a.label), sizeKey(b.label)),
  );
}

/**
 * Every size is sold out. (There is no «few sizes left» hint: the number of sizes in stock says
 * nothing about how many items are left, so it is never shown as a stock warning.)
 */
export type StockHint = { kind: "none" };

/**
 * Every size once (by sizeKey), in the filter's order: the circles on the front of the card,
 * sold-out ones included, labelled as the filter writes them (3XL, 4XL, XXL, One size). A size
 * is in stock when any of its spellings is. Empty labels are dropped.
 */
export function uniqueSizes(sizes: readonly ProductSize[]): ProductSize[] {
  const result: ProductSize[] = [];
  const indexByKey = new Map<string, number>();
  for (const size of sortSizes(sizes)) {
    const key = sizeKey(size.label);
    if (key === "") continue;
    const index = indexByKey.get(key);
    const merged = index === undefined ? undefined : result[index];
    if (index === undefined || merged === undefined) {
      indexByKey.set(key, result.length);
      // Shown as the filter writes it (sizeKey: XXXL → 3XL, 2XL → XXL, «universal» → One size),
      // so the card and the size filter always agree; the stored data stays as the source wrote it.
      result.push(
        size.quantity === undefined
          ? { label: key, available: isInStock(size) }
          : {
              label: key,
              available: isInStock(size),
              quantity: size.quantity,
            },
      );
    } else {
      // The same size written twice (e.g. two colours): in stock when any copy is; its count is
      // unknown, because counts of two copies are never added up or picked.
      result[index] = {
        label: key,
        available: merged.available || isInStock(size),
      };
    }
  }
  return result;
}

/** In stock: available, and not stated to have 0 items left. */
function isInStock(size: ProductSize): boolean {
  return size.available && size.quantity !== 0;
}

/**
 * The sizes in stock, each once (by sizeKey, the first spelling in stock wins), in the filter's
 * order: the circles on the tile.
 */
export function sizesInStock(sizes: readonly ProductSize[]): ProductSize[] {
  return uniqueSizes(sizes).filter((size) => size.available);
}

/**
 * A size gets the badge with its number of items left when that number is known and from 1 to
 * LOW_STOCK_QUANTITY («залишилось мало», like on the brands' sites). A product decision
 * (2026-12-02: 1–2), kept in this one place.
 */
export const LOW_STOCK_QUANTITY = 2;

/**
 * The number on the size's badge, or null for no badge: only a size in stock whose exact count
 * (from the source, api.md §2.2) is 1…LOW_STOCK_QUANTITY. Unknown counts, 3 or more, and
 * sold-out sizes (grey and struck through instead) get no badge.
 */
export function lowStockQuantity(size: ProductSize): number | null {
  const { quantity } = size;
  if (!isInStock(size) || quantity === undefined) return null;
  if (!Number.isInteger(quantity)) return null;
  return quantity >= 1 && quantity <= LOW_STOCK_QUANTITY ? quantity : null;
}

/**
 * «none» when the card has sizes and every one is sold out (the small grey «Немає в наявності»
 * instead of the circles); null otherwise, also without sizes (brand-made cards).
 */
export function stockHint(
  sizes: readonly ProductSize[] | undefined,
): StockHint | null {
  if (sizes === undefined || sizes.length === 0) return null;
  return sizesInStock(sizes).length === 0 ? { kind: "none" } : null;
}

/**
 * The sizes with few items left, grouped by their count (1 first), each group in the size order:
 * [{ count: 1, labels: ["XS", "S"] }, { count: 2, labels: ["M"] }]. Empty when none.
 */
export function lowStockGroups(
  sizes: readonly ProductSize[],
): { count: number; labels: string[] }[] {
  const byCount = new Map<number, string[]>();
  for (const size of uniqueSizes(sizes)) {
    const count = lowStockQuantity(size);
    if (count === null) continue;
    const labels = byCount.get(count) ?? [];
    labels.push(size.label);
    byCount.set(count, labels);
  }
  return [...byCount.entries()]
    .sort(([a], [b]) => a - b)
    .map(([count, labels]) => ({ count, labels }));
}

/** With this many sizes in stock or fewer, the card says which are left instead of the general note. */
export const FEW_SIZES = 2;

/**
 * Few sizes left in stock (only from availability, never from a count): exactly one →
 * { kind: "one", label } («Залишився лише розмір M»), two → { kind: "few", count: 2 } («Лише 2
 * розміри в наявності»). Null when there are more, none in stock, or no sizes at all.
 */
export type FewSizes =
  { kind: "one"; label: string } | { kind: "few"; count: number };

export function fewSizesInStock(
  sizes: readonly ProductSize[] | undefined,
): FewSizes | null {
  const inStock = sizesInStock(sizes ?? []);
  if (inStock.length === 0 || inStock.length > FEW_SIZES) return null;
  const only = inStock[0];
  return inStock.length === 1 && only !== undefined
    ? { kind: "one", label: only.label }
    : { kind: "few", count: inStock.length };
}
