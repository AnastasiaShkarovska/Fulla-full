import { useCallback, useEffect, useSyncExternalStore } from "react";

/**
 * «Фільтри · N» of the row of filter chips (shared/FiltersBar) and the filter panel of the page
 * (the catalogue and a brand page, /search, /feed). The page owns the panel and renders the row
 * over its content; the store keeps the panel's open state and its count, so the row, the
 * panel and the page agree.
 * A tiny module store on useSyncExternalStore (like cities.ts): no library, no persistence —
 * the panel starts closed on every page.
 */
export interface HeaderFiltersState {
  /** id of the panel of the page that offers filters (aria-controls); null = none mounted. */
  panelId: string | null;
  /** Active filters of that page: «Фільтри · N». */
  count: number;
  open: boolean;
}

/** «Фільтри · N», the first chip of the row (one page with filters at a time). */
export const FILTERS_BUTTON_ID = "filters-bar-toggle";

/** Marks the whole row of chips: a press on any chip is not «outside» the panel. */
export const FILTERS_BAR_ATTRIBUTE = "data-filters-bar";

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
  /** A page with filters is mounted: its panel, closed. */
  register(panelId: string) {
    set({ panelId, open: false });
  },
  /** Only the page that registered can take its panel away (a new page may already be in). */
  unregister(panelId: string) {
    if (state.panelId === panelId) set(CLOSED);
  },
  setCount(count: number) {
    set({ count });
  },
  toggle() {
    if (state.panelId !== null) set({ open: !state.open });
  },
  /** A quick chip of the row («Розмір», «Ціна» …): the panel opens (stays open). */
  open() {
    if (state.panelId !== null) set({ open: true });
  },
  close() {
    set({ open: false });
  },
  /** Tests: back to «no page with filters». */
  reset() {
    set(CLOSED);
  },
};

/** The row's and the page's view of the store. */
export function useHeaderFiltersState(): HeaderFiltersState {
  return useSyncExternalStore(subscribe, headerFilters.get, () => CLOSED);
}

/** The focus goes back to «Фільтри · N» of the row after the panel closes. */
export function focusFiltersButton(options?: FocusOptions) {
  document.getElementById(FILTERS_BUTTON_ID)?.focus(options);
}

/**
 * «Фільтри» from outside the row (the side menu ☰): opens the page's panel as «Фільтри · N»
 * would and puts the focus on that button, as after a press on it; Esc then brings it back
 * there too. False when the page has no filters (the caller goes to the catalogue).
 */
export function openPageFilters(): boolean {
  if (headerFilters.get().panelId === null) return false;
  headerFilters.open();
  focusFiltersButton();
  return true;
}

/** True when a pointer-down landed outside the panel and outside the row of chips. */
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
    element.closest(`[${FILTERS_BAR_ATTRIBUTE}]`) === null
  );
}

/** Esc: closes the open panel and gives the focus back to «Фільтри» (true when it did). */
export function closeFiltersOnEscape(key: string): boolean {
  if (key !== "Escape") return false;
  headerFilters.close();
  focusFiltersButton();
  return true;
}

/**
 * A page's filter panel, opened from its row of chips: registers the page, keeps
 * «Фільтри · N» in step with `count`, and closes the panel on Esc (focus back on the button)
 * and on a click outside it. The open state is the store's, so the row and the page agree.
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
    focusFiltersButton();
  }, []);

  useEffect(() => {
    if (!mine || !open) return;
    function onKey(event: KeyboardEvent) {
      closeFiltersOnEscape(event.key);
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
