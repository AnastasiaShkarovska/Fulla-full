import type { TryOnMode } from "../../api/types";
import { tryOnMode } from "./tryOnState";

/** A finished picture of «Примірка»: its object URL and how it was made. */
export interface TryOnResult {
  url: string;
  mode: TryOnMode;
}

export type TryOnRequestFn = (
  productId: string,
  signal: AbortSignal,
  baseProductId?: string,
) => Promise<{ blob: Blob; mode: string | null }>;

/**
 * The key of a picture: the thing alone («id»), or an addon of «Доповни образ» on the first
 * thing («base:addon»).
 */
export function resultKey(productId: string, baseProductId?: string): string {
  return baseProductId === undefined || baseProductId === productId
    ? productId
    : `${baseProductId}:${productId}`;
}

/**
 * The pictures of ONE «Примірка» window: the first thing alone and every addon picked in
 * «Доповни образ» together with it (key «base:addon»). A picture already made is shown again at
 * once (no second POST /api/try-on); a request still running is shared, never sent twice;
 * switching to another addon does not cancel it, so it is ready when picked again. Closing the
 * window (`clear`) cancels what is still running and frees every picture.
 */
export interface TryOnResults {
  /** The finished picture of this thing (on `baseProductId`), if there is one. */
  get(productId: string, baseProductId?: string): TryOnResult | undefined;
  /** The picture: the finished one, the running request, or a new request. */
  load(productId: string, baseProductId?: string): Promise<TryOnResult>;
  /** «Спробувати ще раз»: forget this picture, so the next `load` asks again. */
  forget(productId: string, baseProductId?: string): void;
  /** The window closed: cancel what still runs, free every picture. */
  clear(): void;
}

export function createTryOnResults(
  request: TryOnRequestFn,
  urls: {
    create: (blob: Blob) => string;
    revoke: (url: string) => void;
  } = {
    create: (blob) => URL.createObjectURL(blob),
    revoke: (url) => URL.revokeObjectURL(url),
  },
): TryOnResults {
  const done = new Map<string, TryOnResult>();
  const running = new Map<string, Promise<TryOnResult>>();
  let controller = new AbortController();

  return {
    get: (productId, baseProductId) =>
      done.get(resultKey(productId, baseProductId)),
    load(productId, baseProductId) {
      const key = resultKey(productId, baseProductId);
      const ready = done.get(key);
      if (ready !== undefined) return Promise.resolve(ready);
      const pending = running.get(key);
      if (pending !== undefined) return pending;
      const signal = controller.signal;
      const base =
        baseProductId === undefined || baseProductId === productId
          ? undefined
          : baseProductId;
      const promise = (
        base === undefined
          ? request(productId, signal)
          : request(productId, signal, base)
      )
        .then(({ blob, mode }) => {
          if (signal.aborted) throw new DOMException("closed", "AbortError");
          const result = { url: urls.create(blob), mode: tryOnMode(mode) };
          done.set(key, result);
          return result;
        })
        .finally(() => {
          if (running.get(key) === promise) running.delete(key);
        });
      running.set(key, promise);
      return promise;
    },
    forget(productId, baseProductId) {
      const key = resultKey(productId, baseProductId);
      const result = done.get(key);
      if (result !== undefined) urls.revoke(result.url);
      done.delete(key);
    },
    clear() {
      controller.abort();
      controller = new AbortController();
      running.clear();
      for (const result of done.values()) urls.revoke(result.url);
      done.clear();
    },
  };
}

/**
 * What «Примірка» shows when the things tried on change (an addon picked in «Доповни образ», or
 * «×» back to the first thing alone): their finished picture at once, else «Приміряємо…» — and
 * whether a request must start. Never a navigation.
 */
export function showThing(
  results: Pick<TryOnResults, "get">,
  productId: string,
  baseProductId?: string,
): {
  state: { kind: "loading" } | ({ kind: "done" } & TryOnResult);
  needsRequest: boolean;
} {
  const ready = results.get(productId, baseProductId);
  return ready === undefined
    ? { state: { kind: "loading" }, needsRequest: true }
    : { state: { kind: "done", ...ready }, needsRequest: false };
}
