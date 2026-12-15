import { catalogTexts as t } from "../../shared/messages";
import { formatThousands, type PriceRange } from "./catalog";

/** How many chosen values a card's heading row names before «+N». */
export const SUMMARY_SHOWN = 2;

/**
 * The chosen values on a card's heading row of the filter panel: «M», «M, L», «M, L +2».
 * Nothing chosen: null (the card shows its «Будь-який» / «Усі» in grey).
 */
export function listSummary(labels: readonly string[]): string | null {
  if (labels.length === 0) return null;
  const shown = labels.slice(0, SUMMARY_SHOWN).join(", ");
  const rest = labels.length - SUMMARY_SHOWN;
  return rest > 0 ? `${shown} ${t.summaryMore(rest)}` : shown;
}

/** «800–3 500 грн», «від 800 грн», «до 3 500 грн»; null without a price filter. */
export function priceSummary(range: PriceRange): string | null {
  const { min, max } = range;
  if (min !== null && max !== null) {
    return t.priceSummaryBetween(formatThousands(min), formatThousands(max));
  }
  if (min !== null) return t.priceSummaryFrom(formatThousands(min));
  if (max !== null) return t.priceSummaryTo(formatThousands(max));
  return null;
}

/** The labels of the chosen keys, in the order they were chosen (a key without an option as is). */
export function chosenLabels(
  selected: readonly string[],
  options: readonly { key: string; label: string }[] | null,
): string[] {
  const byKey = new Map((options ?? []).map((option) => [option.key, option]));
  return selected.map((key) => byKey.get(key)?.label ?? key);
}
