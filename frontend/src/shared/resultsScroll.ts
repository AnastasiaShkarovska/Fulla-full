/**
 * «Новинки», «Всі товари» or a category chosen in the header menu (shared/CatalogMenu): the
 * catalogue (/) scrolls to its results and moves the focus to their heading, so the buyer sees
 * (and a screen reader says) what was chosen. The menu link carries this navigation state; the
 * catalogue reads it once per history entry (location.key), from any page.
 */
export const RESULTS_SCROLL_STATE = { scrollToResults: true } as const;

/**
 * «Фільтри» of the side menu on a page without filters (the cart, the checkout …): the
 * catalogue's «Усі товари» with its filter panel open and the focus on «Фільтри · N».
 */
export const OPEN_FILTERS_STATE = {
  ...RESULTS_SCROLL_STATE,
  openFilters: true,
} as const;

/** Whether a navigation asked for the catalogue's filter panel to open (OPEN_FILTERS_STATE). */
export function wantsOpenFilters(state: unknown): boolean {
  return (
    typeof state === "object" &&
    state !== null &&
    (state as { openFilters?: unknown }).openFilters === true
  );
}

/** Whether a navigation asked for the scroll to the results (the menu's links). */
export function wantsResultsScroll(state: unknown): boolean {
  return (
    typeof state === "object" &&
    state !== null &&
    (state as { scrollToResults?: unknown }).scrollToResults === true
  );
}

/** prefers-reduced-motion: reduce (false where matchMedia is missing). */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** How long a page that is still growing may make the scroll wait (then it goes anyway). */
export const RESULTS_SCROLL_WAIT_MS = 3000;

/**
 * The window position that puts an element under the header bar: its place in the document
 * minus `scroll-padding-top` of <html> (the bar) and its own `scroll-margin-top`.
 */
export function resultsScrollTop(layout: {
  elementTop: number;
  scrollPaddingTop: number;
  scrollMarginTop: number;
}): number {
  return Math.max(
    0,
    Math.round(
      layout.elementTop - layout.scrollPaddingTop - layout.scrollMarginTop,
    ),
  );
}

/**
 * The element's place in the document by layout (offsetTop), not by its painted box: the
 * entrance animation (shared/reveal.ts) still has it 40px lower while the scroll starts, and
 * scrollIntoView would stop there, leaving the heading under the bar once it rises.
 */
function layoutTop(element: HTMLElement): number {
  let top = 0;
  for (
    let current: HTMLElement | null = element;
    current !== null;
    current = current.offsetParent as HTMLElement | null
  ) {
    top += current.offsetTop;
  }
  return top;
}

/**
 * The catalogue's arrival with RESULTS_SCROLL_STATE (the header menu, «Продовжити покупки»):
 * scrolls the results heading under the bar and focuses it. Returns the cleanup.
 *
 * - Not before the page is tall enough: arriving from a page that was scrolled (the cart),
 *   the window keeps that position while the catalogue is still being laid out, and a scroll
 *   started then is cut short at the page's current end.
 * - Not to a stale place: the blocks above the heading can still grow after the scroll has
 *   started (the header's measured height, the hero carousel once its brand slides come).
 *   While the page settles, a changed place only moves the scroll's end — the same smooth
 *   scroll goes on to it, no second jump — and a wheel, a touch or a key of the buyer's own
 *   ends that at once.
 *
 * One ResizeObserver on <body> for both, at most RESULTS_SCROLL_WAIT_MS.
 */
export function scrollToResultsWhenReady(
  target: HTMLElement,
  reduceMotion: boolean,
  /** Takes the focus once scrolled; the heading itself by default («Фільтри · N» for
   *  OPEN_FILTERS_STATE). */
  focusTarget: HTMLElement = target,
): () => void {
  const root = document.documentElement;
  const top = () =>
    resultsScrollTop({
      elementTop: layoutTop(target),
      scrollPaddingTop:
        parseFloat(getComputedStyle(root).scrollPaddingTop) || 0,
      scrollMarginTop:
        parseFloat(getComputedStyle(target).scrollMarginTop) || 0,
    });
  const reachable = (place: number) =>
    root.scrollHeight - window.innerHeight >= place;
  const behavior: ScrollBehavior = reduceMotion ? "auto" : "smooth";
  const userInput = ["wheel", "touchstart", "keydown"] as const;
  let scrolledTo: number | null = null;
  const scroll = (place: number) => {
    scrolledTo = place;
    window.scrollTo({ top: place, behavior });
  };
  const first = (place: number) => {
    scroll(place);
    focusTarget.focus({ preventScroll: true });
  };
  const update = () => {
    const place = top();
    if (scrolledTo === null) {
      if (reachable(place)) first(place);
    } else if (Math.abs(place - scrolledTo) > 1) {
      scroll(place);
    }
  };
  update();
  if (typeof ResizeObserver === "undefined") {
    if (scrolledTo === null) first(top());
    return () => {};
  }
  const observer = new ResizeObserver(update);
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
    for (const type of userInput) window.removeEventListener(type, stop);
  };
  const timer = setTimeout(() => {
    if (scrolledTo === null) first(top());
    stop();
  }, RESULTS_SCROLL_WAIT_MS);
  observer.observe(document.body);
  for (const type of userInput)
    window.addEventListener(type, stop, { passive: true });
  return stop;
}
