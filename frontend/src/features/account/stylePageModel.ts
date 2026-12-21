/**
 * /account/style «Налаштуй стрічку під себе» as a panel with a summary: the pure parts of the
 * page. The preferences themselves (what is stored and how it ranks the feed) are
 * shared/style — unchanged; this file only reads them for the page.
 */
import { useEffect, useState } from "react";
import type { StylePreferences } from "../../api/types";
import { isColorKey, type ColorKey } from "../../shared/colors";
import {
  categoryLabels,
  colorLabels,
  styleTexts as t,
} from "../../shared/messages";
import {
  isEmptyStyle,
  withColorChoice,
} from "../../shared/style/stylePreferences";
import { styleMatch, type RankableCard } from "../../shared/style/styleRanking";

/** A colour circle: one row, three states by tap. */
export type ColorState = "neutral" | "liked" | "disliked";

export function colorState(prefs: StylePreferences, key: string): ColorState {
  if (prefs.colors.includes(key)) return "liked";
  if (prefs.dislikedColors.includes(key)) return "disliked";
  return "neutral";
}

/**
 * The next state of a circle: without a choice → «люблю» → «не люблю» → without a choice. The
 * same lists as before (`colors` / `dislikedColors`, never both — withColorChoice).
 */
export function nextColorChoice(
  prefs: StylePreferences,
  key: string,
): StylePreferences {
  switch (colorState(prefs, key)) {
    case "neutral":
      return withColorChoice(prefs, key, "colors");
    case "liked":
      return withColorChoice(prefs, key, "dislikedColors");
    case "disliked":
      return withColorChoice(prefs, key, "dislikedColors");
  }
}

/**
 * «≈ N речей піднімуться вище»: the published cards the feed really puts higher — those whose
 * score (styleRanking.styleMatch, the feed's own rule) is above a card without any match, and
 * that have no «Не люблю» colour. Nothing chosen: null (the page asks to choose something).
 */
export function liftedCount(
  cards: readonly RankableCard[],
  prefs: StylePreferences,
  brandKeyOf: (name: string) => string,
): number | null {
  if (isEmptyStyle(prefs)) return null;
  const favourites = new Set(prefs.brands);
  let count = 0;
  for (const card of cards) {
    const match = styleMatch(card, prefs, favourites, brandKeyOf);
    if (match.score > 0 && !match.reasons.includes("dislikedColor")) count += 1;
  }
  return count;
}

/** One chip of the summary: what is chosen and how to take it out. */
export interface ChosenChip {
  id: string;
  label: string;
  kind: "brand" | "liked" | "disliked" | "plain";
  remove: (prefs: StylePreferences) => StylePreferences;
}

const without = <T>(list: readonly T[], value: T) =>
  list.filter((item) => item !== value);

/** Every choice as a chip, in the page's order: brands, colours, styles, sizes and the rest. */
export function chosenChips(
  prefs: StylePreferences,
  brandName: (key: string) => string,
): ChosenChip[] {
  const chips: ChosenChip[] = [];
  for (const key of prefs.brands) {
    chips.push({
      id: `brand:${key}`,
      label: brandName(key),
      kind: "brand",
      remove: (p) => ({ ...p, brands: without(p.brands, key) }),
    });
  }
  const colorName = (key: string) =>
    isColorKey(key)
      ? colorLabels[key as ColorKey].toLocaleLowerCase("uk")
      : key;
  for (const key of prefs.colors) {
    chips.push({
      id: `liked:${key}`,
      label: colorName(key),
      kind: "liked",
      remove: (p) => ({ ...p, colors: without(p.colors, key) }),
    });
  }
  for (const key of prefs.dislikedColors) {
    chips.push({
      id: `disliked:${key}`,
      label: colorName(key),
      kind: "disliked",
      remove: (p) => ({ ...p, dislikedColors: without(p.dislikedColors, key) }),
    });
  }
  for (const key of prefs.styles) {
    chips.push({
      id: `style:${key}`,
      label: (t.styles as Record<string, string>)[key] ?? key,
      kind: "plain",
      remove: (p) => ({ ...p, styles: without(p.styles, key) }),
    });
  }
  for (const size of prefs.topSizes) {
    chips.push({
      id: `top:${size}`,
      label: t.chipTopSize(size),
      kind: "plain",
      remove: (p) => ({ ...p, topSizes: without(p.topSizes, size) }),
    });
  }
  for (const size of prefs.bottomSizes) {
    chips.push({
      id: `bottom:${size}`,
      label: t.chipBottomSize(size),
      kind: "plain",
      remove: (p) => ({ ...p, bottomSizes: without(p.bottomSizes, size) }),
    });
  }
  if (prefs.budgetMinUah !== null || prefs.budgetMaxUah !== null) {
    chips.push({
      id: "budget",
      label: t.chipBudget(prefs.budgetMinUah, prefs.budgetMaxUah),
      kind: "plain",
      remove: (p) => ({ ...p, budgetMinUah: null, budgetMaxUah: null }),
    });
  }
  for (const key of prefs.categories) {
    chips.push({
      id: `category:${key}`,
      label: categoryLabels[key].toLocaleLowerCase("uk"),
      kind: "plain",
      remove: (p) => ({ ...p, categories: without(p.categories, key) }),
    });
  }
  for (const key of prefs.fits) {
    chips.push({
      id: `fit:${key}`,
      label: (t.fits as Record<string, string>)[key] ?? key,
      kind: "plain",
      remove: (p) => ({ ...p, fits: without(p.fits, key) }),
    });
  }
  for (const key of prefs.occasions) {
    chips.push({
      id: `occasion:${key}`,
      label: (t.occasions as Record<string, string>)[key] ?? key,
      kind: "plain",
      remove: (p) => ({ ...p, occasions: without(p.occasions, key) }),
    });
  }
  return chips;
}

const LIST_KEYS = [
  "brands",
  "colors",
  "dislikedColors",
  "styles",
  "topSizes",
  "bottomSizes",
  "categories",
  "fits",
  "occasions",
] as const satisfies readonly (keyof StylePreferences)[];

/** «Є незбережені зміни»: the form differs from what is saved (order of a list doesn't count). */
export function hasUnsavedChanges(
  draft: StylePreferences,
  saved: StylePreferences,
): boolean {
  if (draft.budgetMinUah !== saved.budgetMinUah) return true;
  if (draft.budgetMaxUah !== saved.budgetMaxUah) return true;
  return LIST_KEYS.some((key) => {
    const a = draft[key] as readonly string[];
    const b = new Set(saved[key] as readonly string[]);
    return a.length !== b.size || a.some((item) => !b.has(item));
  });
}

/** The value, `delay` ms after it last changed (the count of the summary: ~300 ms). */
export function useDebouncedValue<T>(value: T, delay: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
