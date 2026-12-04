import { useEffect, useRef, type RefObject } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { paginationTexts as t } from "../messages.uk";
import { pageItems, PAGE_SIZE, shownRange, withPage } from "../pagination";
import {
  prefersReducedMotion,
  RESULTS_SCROLL_STATE,
  scrollToResults,
  wantsResultsScroll,
} from "../resultsScroll";
import styles from "./Pagination.module.css";

interface PaginationViewProps {
  /** The page shown, from 1. */
  page: number;
  totalPages: number;
  /** Every card of the list (not only this page's). */
  totalItems: number;
  pageSize?: number;
  /** The URL's query string now; each link keeps it and changes only ?page=. */
  search: URLSearchParams;
}

/**
 * Under every product grid, centred (hook-free; the tests render it in node): «НАСТУПНА
 * СТОРІНКА →» (not on the last page), «← 1 2 3 … 40 →» with the current page underlined in
 * green («← 2 / 40 →» on a phone), and «Показано 37–72 з 1489 товарів». Each one is a link to
 * ?page=N carrying RESULTS_SCROLL_STATE: the page then scrolls smoothly to the grid's heading.
 * Nothing for a list that fits on one page.
 */
export function PaginationView({
  page,
  totalPages,
  totalItems,
  pageSize = PAGE_SIZE,
  search,
}: PaginationViewProps) {
  if (totalPages <= 1) return null;
  const to = (target: number) => {
    const query = withPage(search, target).toString();
    return { search: query === "" ? "" : `?${query}` };
  };
  const { from, to: last } = shownRange(page, totalItems, pageSize);
  const isFirst = page <= 1;
  const isLast = page >= totalPages;

  const arrow = (direction: "previous" | "next") => {
    const disabled = direction === "previous" ? isFirst : isLast;
    const label = direction === "previous" ? t.previousLabel : t.nextLabel;
    const symbol = direction === "previous" ? "←" : "→";
    return disabled ? (
      <span
        className={styles.arrow}
        aria-disabled="true"
        aria-label={label}
        data-arrow={direction}
      >
        {symbol}
      </span>
    ) : (
      <Link
        className={styles.arrow}
        to={to(direction === "previous" ? page - 1 : page + 1)}
        state={RESULTS_SCROLL_STATE}
        aria-label={label}
        rel={direction === "previous" ? "prev" : "next"}
        data-arrow={direction}
      >
        {symbol}
      </Link>
    );
  };

  return (
    <nav className={styles.pagination} aria-label={t.label}>
      {!isLast && (
        <Link
          className={styles.next}
          to={to(page + 1)}
          state={RESULTS_SCROLL_STATE}
          data-next-page=""
        >
          {t.next} <span aria-hidden="true">→</span>
        </Link>
      )}
      <div className={styles.row}>
        {arrow("previous")}
        <ol className={styles.pages}>
          {pageItems(page, totalPages).map((item, index) =>
            item === "gap" ? (
              <li
                key={`gap-${index}`}
                className={styles.gap}
                aria-hidden="true"
              >
                …
              </li>
            ) : (
              <li key={item}>
                <Link
                  className={styles.page}
                  to={to(item)}
                  state={RESULTS_SCROLL_STATE}
                  aria-label={t.pageLabel(item)}
                  aria-current={item === page ? "page" : undefined}
                >
                  {item}
                </Link>
              </li>
            ),
          )}
        </ol>
        {/* A phone: only «2 / 40» between the arrows. */}
        <span
          className={styles.compact}
          aria-label={t.compactLabel(page, totalPages)}
        >
          {page} / {totalPages}
        </span>
        {arrow("next")}
      </div>
      <p className={styles.shown}>{t.shown(from, last, totalItems)}</p>
    </nav>
  );
}

/** PaginationView with the URL's own query string. */
export function Pagination(props: Omit<PaginationViewProps, "search">) {
  const [search] = useSearchParams();
  return <PaginationView {...props} search={search} />;
}

/**
 * For a grid page that has no scroll of its own (search, «Вподобане»): a page link (its
 * RESULTS_SCROLL_STATE) scrolls `target` — the grid's heading — smoothly to the top and
 * focuses it, once per history entry; never before `ready` (the grid has its height).
 */
export function usePageScroll(
  target: RefObject<HTMLElement | null>,
  ready = true,
): void {
  const location = useLocation();
  const done = useRef<string | null>(null);
  useEffect(() => {
    if (!ready || !wantsResultsScroll(location.state)) return;
    if (done.current === location.key) return;
    done.current = location.key;
    if (target.current !== null) {
      scrollToResults(target.current, prefersReducedMotion());
    }
  }, [location.key, location.state, ready, target]);
}
