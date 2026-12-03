/**
 * The step before swiping: first «Жіноче» / «Чоловіче» / «Все», then the categories of that
 * section. Shown once — until the buyer has chosen (the choice is remembered, shared/genders.ts)
 * — and again from «Розділ: …» above the card. One tap on «Все» and «Почати свайпати» starts
 * the whole feed, so nothing really stands in front of it (BR-03).
 */
import type { ProductCategory } from "../../api/types";
import { CATEGORY_PARAM, GENDER_PARAM } from "../../shared/filterLinks";
import type { SectionChoice } from "../../shared/genders";

/**
 * Offered by itself only to a buyer who has never chosen, and not when the link already names
 * a section (?gender=) or categories (a shared «/feed?category=dresses»).
 */
export function offerStepFirst(
  choice: SectionChoice | null,
  params: URLSearchParams,
): boolean {
  return (
    choice === null && !params.has(GENDER_PARAM) && !params.has(CATEGORY_PARAM)
  );
}

/** The URL after «Почати свайпати»: the section (none for «Все») and exactly these categories. */
export function stepParams(
  params: URLSearchParams,
  choice: SectionChoice,
  categories: readonly ProductCategory[],
): URLSearchParams {
  const next = new URLSearchParams(params);
  next.delete(GENDER_PARAM);
  next.delete(CATEGORY_PARAM);
  if (choice !== "all") next.set(GENDER_PARAM, choice);
  for (const key of categories) next.append(CATEGORY_PARAM, key);
  return next;
}

/** A category pill: on → off, off → on, in the section's order. */
export function toggled(
  selected: readonly ProductCategory[],
  key: ProductCategory,
  order: readonly ProductCategory[],
): ProductCategory[] {
  const set = new Set(selected);
  if (set.has(key)) set.delete(key);
  else set.add(key);
  return order.filter((category) => set.has(category));
}
