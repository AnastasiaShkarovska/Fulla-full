/*
 * States of the buyer header (BuyerHeader.tsx), pure so the rules are tested without a DOM.
 *
 *   full      — at the top of the page: the full header.
 *   compact   — the page has scrolled past the full header: a thin bar.
 *   expanded  — the bar's arrow turned the bar back into the full header, fixed over the
 *               content (the "compactExpanded" state): one header, one logo, not a copy.
 *
 * The header is always fixed at the top; a spacer of the full header's height keeps its place
 * in the page flow in every state, so switching states never moves the page and can never
 * feed back into the scroll position. The state depends on window.scrollY only.
 *
 * Pinned pages (/cart, /checkout: isPinnedPath) show the bar from the top and never the full
 * header on their own: the spacer there is the bar's height, so the page title sits right under
 * the bar. The arrow still opens the full header over the content.
 */

export type HeaderMode = "full" | "compact" | "expanded";

export type HeaderState = {
  mode: HeaderMode;
  /** A pinned page (isPinnedPath): the bar instead of the full header, never "full". */
  pinned: boolean;
  /** Expanded only: the lowest scroll position since opening; scrolling further down than
   * COLLAPSE_SCROLL_PX from it closes the header again. */
  anchorY: number;
};

export type HeaderEvent =
  /**
   * The page scrolled (read once per animation frame). `y` = window.scrollY, `maxY` = the
   * largest real scroll position.
   */
  | { type: "scroll"; y: number; maxY: number }
  /** The bar's arrow (or the bar itself) was clicked; `y` = window.scrollY. */
  | { type: "toggle"; y: number }
  /** Esc, a click outside, another page. */
  | { type: "collapse" }
  /** Another page: pinned or not (isPinnedPath); `y`, `maxY` as for "scroll". */
  | { type: "pin"; pinned: boolean; y: number; maxY: number };

/** The pages that keep the thin bar at the top: the cart and checkout (short pages whose title
 * must sit right under the bar, never ~80px lower under the full header's spacer) and the
 * feed (/feed), whose card gets the whole screen under the bar, and «Вподобане» (/favorites). */
export function isPinnedPath(pathname: string): boolean {
  return (
    pathname === "/cart" ||
    pathname === "/checkout" ||
    pathname === "/feed" ||
    pathname === "/favorites"
  );
}

/** How far the page may scroll down under the expanded header before it closes. */
export const COLLAPSE_SCROLL_PX = 40;

/**
 * Hysteresis of full ↔ compact, by window.scrollY only: the bar appears once the page has
 * scrolled more than COMPACT_AFTER_PX, and the full header comes back only below
 * FULL_BEFORE_PX. Between the two nothing changes, so a scroll position hovering around one
 * threshold can never make the header flip back and forth.
 */
export const COMPACT_AFTER_PX = 80;
export const FULL_BEFORE_PX = 40;

/**
 * A page that cannot scroll past COMPACT_AFTER_PX (e.g. /account on a laptop: ~77px) still gets
 * the bar: scrolled to its very end, the header compacts. But never below this, so a band above
 * FULL_BEFORE_PX stays and a page that barely scrolls keeps the full header.
 */
export const MIN_COMPACT_Y = FULL_BEFORE_PX + 16;

/**
 * The scroll position from which the full header turns into the bar: just past
 * COMPACT_AFTER_PX, or the end of a shorter page, but at least MIN_COMPACT_Y.
 */
export function compactFromY(maxY: number): number {
  return Math.max(
    MIN_COMPACT_Y,
    Math.min(COMPACT_AFTER_PX + 1, Math.max(maxY, 0)),
  );
}

export const INITIAL_HEADER_STATE: HeaderState = {
  mode: "full",
  anchorY: 0,
  pinned: false,
};

/** The first state on a page: the bar at once on a pinned page. */
export function initialHeaderState(pathname: string): HeaderState {
  return isPinnedPath(pathname)
    ? { mode: "compact", anchorY: 0, pinned: true }
    : INITIAL_HEADER_STATE;
}

function compact(state: HeaderState): HeaderState {
  return { mode: "compact", anchorY: 0, pinned: state.pinned };
}

/**
 * window.scrollY limited to [0, maxY]: rubber-band overscroll on macOS / iOS reports values
 * below 0 or above the end of the page, which must not count as scrolling.
 */
export function clampScroll(y: number, maxY: number): number {
  if (!Number.isFinite(y)) return 0;
  return Math.min(Math.max(y, 0), Math.max(maxY, 0));
}

/** Next state. Returns the same object when nothing changes, so React skips the render. */
export function headerReducer(
  state: HeaderState,
  event: HeaderEvent,
): HeaderState {
  switch (event.type) {
    case "toggle":
      if (state.mode === "compact") {
        return { mode: "expanded", anchorY: event.y, pinned: state.pinned };
      }
      return state.mode === "expanded" ? compact(state) : state;
    case "collapse":
      return state.mode === "expanded" ? compact(state) : state;
    case "pin": {
      if (event.pinned === state.pinned) return state;
      if (event.pinned) return { mode: "compact", anchorY: 0, pinned: true };
      // Leaving a pinned page: the ordinary rules for where the new page is scrolled to.
      const y = clampScroll(event.y, event.maxY);
      const unpinned: HeaderState = {
        mode: "compact",
        anchorY: 0,
        pinned: false,
      };
      return y < FULL_BEFORE_PX ? INITIAL_HEADER_STATE : unpinned;
    }
    case "scroll": {
      const y = clampScroll(event.y, event.maxY);
      if (state.pinned) {
        // Only the expanded header reacts: scrolling down closes it, as anywhere.
        if (state.mode !== "expanded") return state;
        if (y - state.anchorY > COLLAPSE_SCROLL_PX) return compact(state);
        return y < state.anchorY ? { ...state, anchorY: y } : state;
      }
      if (y < FULL_BEFORE_PX) {
        return state.mode === "full" ? state : INITIAL_HEADER_STATE;
      }
      switch (state.mode) {
        case "full":
          return y >= compactFromY(event.maxY) ? compact(state) : state;
        case "compact":
          return state;
        case "expanded":
          if (y - state.anchorY > COLLAPSE_SCROLL_PX) return compact(state);
          // Scrolling up moves the anchor, so "further down" is counted from the lowest point.
          return y < state.anchorY ? { ...state, anchorY: y } : state;
      }
    }
  }
}

/**
 * Esc closes the expanded header, unless something opened inside it (the burger menu with
 * city and language, a dropdown list) is open: that closes first, on its own.
 */
export function closesOnKey(
  mode: HeaderMode,
  key: string,
  nestedOpen: boolean,
): boolean {
  return mode === "expanded" && key === "Escape" && !nestedOpen;
}
