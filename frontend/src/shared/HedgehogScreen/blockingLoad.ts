import { useEffect, useId, useSyncExternalStore } from "react";
import { ApiError } from "../../api/client";

/**
 * The page's MAIN data (the feed of the home page, catalogue and brand pages, the search
 * results, the cart, the cabinet's lists): a page passes its main query to useBlockingQuery,
 * and HedgehogGate shows the full-screen hedgehog while one of them loads for the first time
 * (after HEDGEHOG_DELAY_MS) or failed for a network / server reason.
 *
 * Only the first load counts (no data yet): a background refetch, a mutation (the cart's
 * count, a like, a swipe), the feed's next cards and the search suggestions never pass here.
 */

/** The loading screen appears only when the page waits longer than this. */
export const HEDGEHOG_DELAY_MS = 2000;
/** Once shown, it stays at least this long, so it never just blinks. */
export const HEDGEHOG_MIN_SHOW_MS = 600;

/** What a page's main query looks like to the gate (a TanStack Query result fits). */
export interface BlockingQuery {
  data: unknown;
  isPending: boolean;
  fetchStatus: "fetching" | "paused" | "idle";
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
}

interface Entry {
  loading: boolean;
  error: unknown;
  refetch: () => unknown;
}

export interface BlockingState {
  /** A main query is loading for the first time. */
  loading: boolean;
  /** A main query failed for a network / server reason (isBlockingError), or null. */
  error: unknown;
  /** Asks again every failed main query. */
  retry: () => void;
}

const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
let snapshot: BlockingState = { loading: false, error: null, retry: () => {} };

function publish() {
  const list = [...entries.values()];
  const failed = list.filter((entry) => entry.error !== null);
  snapshot = {
    loading: list.some((entry) => entry.loading),
    error: failed[0]?.error ?? null,
    retry: () => {
      for (const entry of failed) void entry.refetch();
    },
  };
  for (const listener of listeners) listener();
}

/** Registers (or updates) one main query; returns the function that removes it. */
export function setBlocking(id: string, entry: Entry): () => void {
  entries.set(id, entry);
  publish();
  return () => {
    entries.delete(id);
    publish();
  };
}

export function subscribeBlocking(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function blockingState(): BlockingState {
  return snapshot;
}

/** The state of every registered main query (HedgehogGate). */
export function useBlockingState(): BlockingState {
  return useSyncExternalStore(subscribeBlocking, blockingState, blockingState);
}

/**
 * An error that deserves the full-screen hedgehog: no answer at all (the network) or a server
 * failure (5xx, SERVICE_UNAVAILABLE). A 4xx stays with the page: validation hints by the
 * fields, 401 → the login (api/client.ts), 404 → «не знайдено».
 */
export function isBlockingError(error: unknown): boolean {
  if (error === null || error === undefined) return false;
  if (error instanceof ApiError) return error.status >= 500;
  // A request we cancelled ourselves is no failure.
  if (error instanceof Error && error.name === "AbortError") return false;
  return true;
}

/** The entry of a query: loading only on its first load, an error only without data. */
export function blockingEntry(query: BlockingQuery): Entry {
  const noData = query.data === undefined;
  return {
    loading: query.isPending && query.fetchStatus === "fetching",
    error:
      noData && query.isError && isBlockingError(query.error)
        ? query.error
        : null,
    refetch: query.refetch,
  };
}

/** A page's main query: the hedgehog covers the page while it first loads or if it fails. */
export function useBlockingQuery(query: BlockingQuery): void {
  const id = useId();
  const entry = blockingEntry(query);
  const { loading, error, refetch } = entry;
  useEffect(
    () => setBlocking(id, { loading, error, refetch }),
    [id, loading, error, refetch],
  );
}

/**
 * The timing of the loading screen: `busy` turns it on only after `delayMs` of waiting, and
 * once on it stays at least `minShowMs`. `onChange` gets every change of the shown state.
 */
export function createLoadingGate({
  delayMs = HEDGEHOG_DELAY_MS,
  minShowMs = HEDGEHOG_MIN_SHOW_MS,
  onChange,
}: {
  delayMs?: number;
  minShowMs?: number;
  onChange: (shown: boolean) => void;
}) {
  let busy = false;
  let shown = false;
  let shownAt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const clear = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const show = (next: boolean) => {
    if (shown === next) return;
    shown = next;
    if (next) shownAt = Date.now();
    onChange(next);
  };
  return {
    setBusy(next: boolean) {
      if (next === busy) return;
      busy = next;
      clear();
      if (busy) {
        if (!shown) timer = setTimeout(() => show(true), delayMs);
        return;
      }
      if (!shown) return;
      const left = minShowMs - (Date.now() - shownAt);
      if (left <= 0) show(false);
      else timer = setTimeout(() => show(false), left);
    },
    dispose: clear,
  };
}
