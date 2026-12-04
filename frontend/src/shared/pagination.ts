/**
 * Numbered pages of every product grid (the catalogue, «Новинки», categories, brand pages, the
 * search and «Вподобане»; never the swipe feed): 36 cards a page, the page in the URL (?page=2,
 * page 1 has none), so «Назад» / «Вперед», a reload and a shared link keep it. Hook-free; the
 * markup is shared/Pagination/Pagination.tsx.
 */

export const PAGE_PARAM = "page";
/** Cards on one page of a grid (and the default pageSize of GET /api/search). */
export const PAGE_SIZE = 36;

/** ?page= of the URL: a whole number from 1; anything else (or nothing) is page 1. */
export function pageInUrl(params: URLSearchParams): number {
  const raw = params.get(PAGE_PARAM);
  if (raw === null || !/^\d{1,5}$/.test(raw)) return 1;
  return Math.max(1, Number(raw));
}

/** `params` on page `page` (page 1 drops ?page=). */
export function withPage(
  params: URLSearchParams,
  page: number,
): URLSearchParams {
  const next = new URLSearchParams(params);
  if (page <= 1) next.delete(PAGE_PARAM);
  else next.set(PAGE_PARAM, String(page));
  return next;
}

/** `params` back on page 1: every change of a filter, category, section or sort. */
export function withoutPage(params: URLSearchParams): URLSearchParams {
  return withPage(params, 1);
}

/** How many pages `total` cards need (0 for none). */
export function totalPagesOf(total: number, size = PAGE_SIZE): number {
  return Math.ceil(Math.max(0, total) / size);
}

/** The page actually shown: ?page= past the last page shows the last one; none = page 1. */
export function clampPage(page: number, totalPages: number): number {
  return Math.min(Math.max(1, page), Math.max(1, totalPages));
}

/** The cards of one page of an already filtered list. */
export function pageSlice<T>(
  items: readonly T[],
  page: number,
  size = PAGE_SIZE,
): readonly T[] {
  return items.slice((page - 1) * size, page * size);
}

/** «Показано 37–72 з 1489»: the first and the last card of the page, from 1. */
export function shownRange(
  page: number,
  total: number,
  size = PAGE_SIZE,
): { from: number; to: number } {
  if (total <= 0) return { from: 0, to: 0 };
  return { from: (page - 1) * size + 1, to: Math.min(page * size, total) };
}

/** A page number of the row, or «…» for the pages left out. */
export type PageItem = number | "gap";

/**
 * The page numbers of «← 1 2 3 … 40 →»: the first, the last, the current one and one on each
 * side of it; a left-out run becomes «…», except a single page, which is shown itself (a «…»
 * would be no shorter).
 */
export function pageItems(current: number, totalPages: number): PageItem[] {
  if (totalPages <= 0) return [];
  const shown = new Set([1, totalPages]);
  for (let page = current - 1; page <= current + 1; page++) {
    if (page >= 1 && page <= totalPages) shown.add(page);
  }
  const pages = [...shown].sort((a, b) => a - b);
  const items: PageItem[] = [];
  pages.forEach((page, index) => {
    const before = pages[index - 1];
    if (before !== undefined && page - before === 2) items.push(before + 1);
    else if (before !== undefined && page - before > 2) items.push("gap");
    items.push(page);
  });
  return items;
}
