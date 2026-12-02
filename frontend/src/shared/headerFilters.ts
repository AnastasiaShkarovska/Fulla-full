import { useCallback, useEffect, useSyncExternalStore } from "react";

/**
 * «Фільтри» in the buyer header (BuyerHeader → HeaderFiltersButton.tsx) and the filter panel of the
 * page under it (the catalogue and a brand page, /search, /feed). The page owns the panel; the
 * header only shows the button while such a page is mounted, with its count, and toggles it.
 * A tiny module store on useSyncExternalStore (like cities.ts): no library, no persistence —
 * the panel starts closed on every page.
 */
export interface HeaderFiltersState {
  /** id of the panel of the page that offers filters (aria-controls); null = no button. */
  panelId: string | null;
  /** Active filters of that page: the badge on the button. */
  count: number;
  open: boolean;
}

/** One id for the button in the full header and in the compact bar (only one is shown). */
export const HEADER_FILTERS_BUTTON_ID = "header-filters";

const CLOSED: HeaderFiltersState = { panelId: null, count: 0, open: false };
let state: HeaderFiltersState = CLOSED;
const listeners = new Set<() => void>();

function set(next: Partial<HeaderFiltersState>) {
  const merged = { ...state, ...next };
  if (
    merged.panelId === state.panelId &&
    merged.count === state.count &&
    merged.open === state.open
  ) {
    return;
  }
  state = merged;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const headerFilters = {
  get: (): HeaderFiltersState => state,
  /** A page with filters is mounted: the header shows «Фільтри» for its panel, closed. */
  register(panelId: string) {
    set({ panelId, open: false });
  },
  /** Only the page that registered can take the button away (a new page may already be in). */
  unregister(panelId: string) {
    if (state.panelId === panelId) set(CLOSED);
  },
  setCount(count: number) {
    set({ count });
  },
  toggle() {
    if (state.panelId !== null) set({ open: !state.open });
  },
  close() {
    set({ open: false });
  },
  /** Tests: back to «no page with filters». */
  reset() {
    set(CLOSED);
  },
};

/** The header's view of the store. */
export function useHeaderFiltersState(): HeaderFiltersState {
  return useSyncExternalStore(subscribe, headerFilters.get, () => CLOSED);
}

/** The focus goes back to «Фільтри» in the header after the panel closes. */
export function focusHeaderFilters(options?: FocusOptions) {
  document.getElementById(HEADER_FILTERS_BUTTON_ID)?.focus(options);
}

/** True when a pointer-down landed outside the panel and outside the header's button. */
export function isOutsideFilters(
  target: EventTarget | null,
  panelId: string,
): boolean {
  const element = target as {
    closest?: (selector: string) => unknown;
  } | null;
  if (typeof element?.closest !== "function") return false;
  return (
    element.closest(`#${panelId}`) === null &&
    element.closest(`#${HEADER_FILTERS_BUTTON_ID}`) === null
  );
}

/**
 * A page's filter panel, opened from the header: registers the page (the button appears),
 * keeps the badge in step with `count`, and closes the panel on Esc (focus back on the button)
 * and on a click outside it. The open state is the store's, so the header and the page agree.
 * `closeOnOutside` is off while something above the panel (a modal) takes the clicks.
 */
export function useHeaderFilters(
  panelId: string,
  count: number,
  { closeOnOutside = true }: { closeOnOutside?: boolean } = {},
) {
  const { open, panelId: owner } = useHeaderFiltersState();
  const mine = owner === panelId;

  useEffect(() => {
    headerFilters.register(panelId);
    return () => headerFilters.unregister(panelId);
  }, [panelId]);

  useEffect(() => {
    if (mine) headerFilters.setCount(count);
  }, [mine, count]);

  const close = useCallback(() => {
    headerFilters.close();
    focusHeaderFilters();
  }, []);

  useEffect(() => {
    if (!mine || !open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      headerFilters.close();
      focusHeaderFilters();
    }
    function onPointerDown(event: PointerEvent) {
      if (closeOnOutside && isOutsideFilters(event.target, panelId)) {
        headerFilters.close();
      }
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [mine, open, panelId, closeOnOutside]);

  return {
    open: mine && open,
    close,
    toggle: headerFilters.toggle,
  };
}
