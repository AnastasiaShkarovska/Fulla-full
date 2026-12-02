/**
 * «Новинки», «Всі товари» or a category chosen in the header menu (shared/CategoryMenu): the
 * catalogue (/) scrolls to its results and moves the focus to their heading, so the buyer sees
 * (and a screen reader says) what was chosen. The menu link carries this navigation state; the
 * catalogue reads it once per history entry (location.key), from any page.
 */
export const RESULTS_SCROLL_STATE = { scrollToResults: true } as const;

/** Whether a navigation asked for the scroll to the results (the menu's links). */
export function wantsResultsScroll(state: unknown): boolean {
  return (
    typeof state === "object" &&
    state !== null &&
    (state as { scrollToResults?: unknown }).scrollToResults === true
  );
}

/** What scrollToResults uses of an element (an HTMLElement; small for the tests). */
export interface ResultsScrollTarget {
  scrollIntoView(options: ScrollIntoViewOptions): void;
  focus(options: FocusOptions): void;
}

/**
 * Scrolls `target` to the top of the window (smoothly, or at once with prefers-reduced-motion)
 * and focuses it without a second scroll. The sticky header is kept clear by CSS:
 * `scroll-padding-top` on <html> (BuyerHeader) plus the target's `scroll-margin-top`.
 */
export function scrollToResults(
  target: ResultsScrollTarget,
  reduceMotion: boolean,
): void {
  target.scrollIntoView({
    block: "start",
    behavior: reduceMotion ? "auto" : "smooth",
  });
  target.focus({ preventScroll: true });
}

/** prefers-reduced-motion: reduce (false where matchMedia is missing). */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
