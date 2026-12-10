/**
 * «Твій стиль»: the buyer's style preferences in this browser. A guest keeps them only here
 * (localStorage, one versioned key); a logged-in buyer's copy follows the server
 * (styleSync.ts): saved there on every change, read from there on every visit, sent there once
 * after login when the guest chose something. Logout forgets them here.
 *
 * The ordering itself (styleRanking.ts) reads this copy, so the feed never waits for the server.
 */
import { useSyncExternalStore } from "react";
import type {
  FitKey,
  OccasionKey,
  ProductCategory,
  StyleKey,
  StylePreferences,
} from "../../api/types";
import { CATEGORY_KEYS } from "../categories";
import { COLOR_KEYS, isColorKey } from "../colors";
import {
  browserStorage,
  safeGet,
  safeRemove,
  safeSet,
  type KeyValueStorage,
} from "../storage";

export const STYLE_KEYS = [
  "basic",
  "classic",
  "casual",
  "sport",
  "street",
  "romantic",
  "minimal",
  "ethno",
  "evening",
] as const satisfies readonly StyleKey[];

export const FIT_KEYS = [
  "fitted",
  "straight",
  "oversized",
] as const satisfies readonly FitKey[];

export const OCCASION_KEYS = [
  "everyday",
  "office",
  "date",
  "party",
  "travel",
] as const satisfies readonly OccasionKey[];

export const TOP_SIZES = ["XS", "S", "M", "L", "XL"] as const;
export const BOTTOM_LETTER_SIZES = ["XS", "S", "M", "L", "XL"] as const;
export const BOTTOM_NUMBER_SIZES = [
  "24",
  "25",
  "26",
  "27",
  "28",
  "29",
  "30",
  "31",
  "32",
  "33",
  "34",
] as const;
export const BOTTOM_SIZES = [
  ...BOTTOM_LETTER_SIZES,
  ...BOTTOM_NUMBER_SIZES,
] as const;

/** The categories one can choose: all but «Інше». */
export const STYLE_CATEGORY_KEYS: readonly ProductCategory[] =
  CATEGORY_KEYS.filter((key) => key !== "other");

/** «Бюджет»: the slider's range and step, whole hryvnias (the server's limit too). */
export const BUDGET_MIN = 0;
export const BUDGET_MAX = 20_000;
export const BUDGET_STEP = 100;

export const EMPTY_STYLE: StylePreferences = {
  brands: [],
  colors: [],
  dislikedColors: [],
  styles: [],
  topSizes: [],
  bottomSizes: [],
  categories: [],
  fits: [],
  occasions: [],
  budgetMinUah: null,
  budgetMaxUah: null,
  personalFeed: true,
  updatedAt: null,
};

/** Nothing chosen (the personal-feed switch doesn't count as a choice). */
export function isEmptyStyle(prefs: StylePreferences): boolean {
  return choiceCount(prefs) === 0;
}

/** How many things are chosen: each list item, and the budget as one. */
export function choiceCount(prefs: StylePreferences): number {
  return (
    prefs.brands.length +
    prefs.colors.length +
    prefs.dislikedColors.length +
    prefs.styles.length +
    prefs.topSizes.length +
    prefs.bottomSizes.length +
    prefs.categories.length +
    prefs.fits.length +
    prefs.occasions.length +
    (prefs.budgetMinUah !== null || prefs.budgetMaxUah !== null ? 1 : 0)
  );
}

/** The feed and «Усі товари» are ordered for the buyer: something chosen and the switch on. */
export function isPersonalOn(prefs: StylePreferences): boolean {
  return prefs.personalFeed && !isEmptyStyle(prefs);
}

/** A list item added or removed. */
export function toggled<T>(list: readonly T[], value: T): T[] {
  return list.includes(value)
    ? list.filter((item) => item !== value)
    : [...list, value];
}

/**
 * A colour in «Люблю» or «Не люблю»: choosing it in one list takes it out of the other (a colour
 * is never both), choosing it again takes it out.
 */
export function withColorChoice(
  prefs: StylePreferences,
  key: string,
  list: "colors" | "dislikedColors",
): StylePreferences {
  const other = list === "colors" ? "dislikedColors" : "colors";
  return {
    ...prefs,
    [list]: toggled(prefs[list], key),
    [other]: prefs[other].filter((item) => item !== key),
  };
}

/** The request body of PUT /api/me/style-preferences. */
export function toRequest(prefs: StylePreferences) {
  const { updatedAt, ...request } = prefs;
  void updatedAt;
  return request;
}

/* ---------- reading untrusted JSON (localStorage, a server answer) ---------- */

function strings(value: unknown, allowed?: readonly string[]): string[] {
  if (!Array.isArray(value)) return [];
  const known = allowed === undefined ? null : new Set(allowed);
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || result.includes(item)) continue;
    if (known !== null && !known.has(item)) continue;
    result.push(item);
  }
  return result;
}

function budget(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= BUDGET_MIN &&
    value <= BUDGET_MAX
    ? value
    : null;
}

/** Any value → valid preferences: unknown values are dropped, missing ones are empty. */
export function parseStyle(value: unknown): StylePreferences {
  if (typeof value !== "object" || value === null) return EMPTY_STYLE;
  const raw = value as Record<string, unknown>;
  const colors: string[] = strings(raw.colors, COLOR_KEYS).filter(isColorKey);
  let min = budget(raw.budgetMinUah);
  let max = budget(raw.budgetMaxUah);
  if (max === 0) max = null;
  if (min !== null && max !== null && min > max) [min, max] = [max, min];
  return {
    brands: strings(raw.brands).slice(0, 50),
    colors,
    dislikedColors: strings(raw.dislikedColors, COLOR_KEYS).filter(
      (key) => !colors.includes(key),
    ),
    styles: strings(raw.styles, STYLE_KEYS) as StyleKey[],
    topSizes: strings(raw.topSizes, TOP_SIZES),
    bottomSizes: strings(raw.bottomSizes, BOTTOM_SIZES),
    categories: strings(
      raw.categories,
      STYLE_CATEGORY_KEYS,
    ) as ProductCategory[],
    fits: strings(raw.fits, FIT_KEYS) as FitKey[],
    occasions: strings(raw.occasions, OCCASION_KEYS) as OccasionKey[],
    budgetMinUah: min,
    budgetMaxUah: max,
    personalFeed: raw.personalFeed !== false,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : null,
  };
}

/* ---------- the copy in this browser ---------- */

export const STYLE_STORAGE_KEY = "fulla.style.v1";

/**
 * What is stored: the preferences, when they were last changed here, and whether that change
 * has still to reach the server (a guest's choices, or a save that failed).
 */
export interface StoredStyle {
  prefs: StylePreferences;
  /** ISO time of the last change in this browser; null = never changed here. */
  changedAt: string | null;
  /** Changed here and not yet on the server. */
  unsent: boolean;
}

const NOTHING: StoredStyle = {
  prefs: EMPTY_STYLE,
  changedAt: null,
  unsent: false,
};

export function parseStored(raw: string | null): StoredStyle {
  if (raw === null) return NOTHING;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return NOTHING;
    const { version, prefs, changedAt, unsent } = parsed as Record<
      string,
      unknown
    >;
    if (version !== 1) return NOTHING;
    return {
      prefs: parseStyle(prefs),
      changedAt: typeof changedAt === "string" ? changedAt : null,
      unsent: unsent === true,
    };
  } catch {
    return NOTHING;
  }
}

export interface StyleStore {
  read(): StoredStyle;
  /** A change made here (the form, the switch): remembered as not yet sent. */
  change(prefs: StylePreferences, now?: Date): void;
  /** The server's preferences: they replace the copy here, nothing left to send. */
  fromServer(prefs: StylePreferences): void;
  /** Logout: forgotten here. */
  clear(): void;
  subscribe(listener: () => void): () => void;
  /** The storage was changed elsewhere (another tab): the pages read it again. */
  refresh(): void;
}

export function createStyleStore(
  getStorage: () => KeyValueStorage | undefined = browserStorage,
): StyleStore {
  let cache: { raw: string | null; value: StoredStyle } | null = null;
  // Blocked storage: it still works for this page view.
  let memory: string | null = null;
  const listeners = new Set<() => void>();

  function raw(): string | null {
    const storage = getStorage();
    return storage === undefined ? memory : safeGet(storage, STYLE_STORAGE_KEY);
  }

  function read(): StoredStyle {
    const current = raw();
    if (cache === null || cache.raw !== current) {
      cache = { raw: current, value: parseStored(current) };
    }
    return cache.value;
  }

  function write(value: StoredStyle | null): void {
    const storage = getStorage();
    const text =
      value === null ? null : JSON.stringify({ version: 1, ...value });
    memory = text;
    if (storage !== undefined) {
      if (text === null) safeRemove(storage, STYLE_STORAGE_KEY);
      else safeSet(storage, STYLE_STORAGE_KEY, text);
    }
    for (const listener of listeners) listener();
  }

  return {
    read,
    change(prefs, now = new Date()) {
      write({ prefs, changedAt: now.toISOString(), unsent: true });
    },
    fromServer(prefs) {
      write({ prefs, changedAt: read().changedAt, unsent: false });
    },
    clear() {
      write(null);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh() {
      for (const listener of listeners) listener();
    },
  };
}

/** The app's one store. */
export const styleStore = createStyleStore();

/** The preferences as the pages see them; re-renders on every change (also from another tab). */
export function useStylePreferences(
  store: StyleStore = styleStore,
): StylePreferences {
  return useSyncExternalStore(
    store.subscribe,
    () => store.read().prefs,
    () => EMPTY_STYLE,
  );
}

if (typeof window !== "undefined") {
  // Another tab changed them: this one follows.
  window.addEventListener("storage", (event) => {
    if (event.key === STYLE_STORAGE_KEY) styleStore.refresh();
  });
}
