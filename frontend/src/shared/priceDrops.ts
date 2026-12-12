import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { getPriceDrops } from "../api/client";
import type { FeedCard, FeedResponse, PriceDropsResponse } from "../api/types";
import { useBuyerSession } from "./buyerSession";
import { feedQueryKey } from "./feedQuery";
import {
  favoriteList,
  useProductList,
  type SavedProduct,
} from "./productLists";
import {
  browserStorage,
  safeGet,
  safeSet,
  type KeyValueStorage,
} from "./storage";

/**
 * «Вподобане подешевшало»: favourites that cost less now than when they were liked.
 *
 * A guest's «Вподобане» keeps each product's `priceUah` of the moment of the like (it is never
 * refreshed for a guest), so the drop is that price minus the card's current price in the feed.
 * A logged-in buyer's list is a copy of the server's (refreshed with current prices), so the
 * server tells it: GET /api/buyer/favorites/price-drops.
 */
export interface PriceDropInfo {
  /** How much cheaper it is now, UAH (> 0). */
  dropUah: number;
  /** The price now: a further drop counts as new again for the header's dot. */
  priceUah: number;
}

export type PriceDrops = ReadonlyMap<string, PriceDropInfo>;

const NONE: PriceDrops = new Map();

/** A guest's drops: saved price (at the like) − the card's current price, when positive. */
export function guestPriceDrops(
  saved: readonly Pick<SavedProduct, "id" | "priceUah">[],
  feed: readonly Pick<FeedCard, "id" | "priceUah">[] | undefined,
): PriceDrops {
  if (feed === undefined || saved.length === 0) return NONE;
  const now = new Map(feed.map((card) => [card.id, card.priceUah]));
  const drops = new Map<string, PriceDropInfo>();
  for (const item of saved) {
    const current = now.get(item.id);
    if (current !== undefined && current < item.priceUah) {
      drops.set(item.id, {
        dropUah: item.priceUah - current,
        priceUah: current,
      });
    }
  }
  return drops;
}

/** The server's answer for a buyer; only real drops of products still in the list. */
export function serverPriceDrops(
  response: PriceDropsResponse | undefined,
  inList: ReadonlySet<string>,
): PriceDrops {
  if (response === undefined) return NONE;
  const drops = new Map<string, PriceDropInfo>();
  for (const item of response.items) {
    const drop =
      item.dropUah > 0 ? item.dropUah : item.priceAtLikeUah - item.priceUah;
    if (drop > 0 && inList.has(item.productId)) {
      drops.set(item.productId, { dropUah: drop, priceUah: item.priceUah });
    }
  }
  return drops;
}

/** The drops of «Вподобане»: from the feed for a guest, from the server for a buyer. */
export function usePriceDrops(): PriceDrops {
  const saved = useProductList(favoriteList);
  const { isLoggedIn } = useBuyerSession();
  const server = useQuery({
    queryKey: ["buyer", "price-drops"],
    queryFn: getPriceDrops,
    enabled: isLoggedIn,
    staleTime: 60_000,
    retry: false,
  });
  // Only the feed already loaded by the page (the catalogue, /feed, «Вподобане»): never a new
  // read of the whole feed just for this.
  const feed = useQuery<FeedResponse>({
    queryKey: feedQueryKey,
    enabled: false,
  });
  const feedItems = feed.data?.items;
  return useMemo(() => {
    if (isLoggedIn) {
      return serverPriceDrops(server.data, new Set(saved.map((s) => s.id)));
    }
    return guestPriceDrops(saved, feedItems);
  }, [isLoggedIn, server.data, saved, feedItems]);
}

/* ---------- The header's red dot: drops not seen on «Вподобане» yet ---------- */

export const PRICE_DROPS_SEEN_STORAGE_KEY = "fulla.priceDrops.seen.v1";

/** One drop as seen: the product and its price then («id@price»). */
export function dropKey(id: string, drop: PriceDropInfo): string {
  return `${id}@${drop.priceUah}`;
}

/** Whether some drop was not seen on «Вподобане» yet (a new one, or a further drop). */
export function hasUnseenDrops(
  drops: PriceDrops,
  seen: ReadonlySet<string>,
): boolean {
  for (const [id, drop] of drops) {
    if (!seen.has(dropKey(id, drop))) return true;
  }
  return false;
}

function parseSeen(raw: string | null): readonly string[] {
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      (parsed as { version?: unknown }).version !== 1
    ) {
      return [];
    }
    const keys = (parsed as { keys?: unknown }).keys;
    return Array.isArray(keys)
      ? keys.filter((key): key is string => typeof key === "string")
      : [];
  } catch {
    return [];
  }
}

export interface DropsSeenStore {
  read(): ReadonlySet<string>;
  /** «Вподобане» opened: every drop shown now counts as seen (and only those are kept). */
  markSeen(drops: PriceDrops): void;
  subscribe(listener: () => void): () => void;
}

export function createDropsSeenStore(
  getStorage: () => KeyValueStorage | undefined = browserStorage,
): DropsSeenStore {
  const listeners = new Set<() => void>();
  let lastRaw: string | null | undefined;
  let last: ReadonlySet<string> = new Set();
  let memory: ReadonlySet<string> | null = null;
  function read(): ReadonlySet<string> {
    if (memory !== null) return memory;
    const raw = safeGet(getStorage(), PRICE_DROPS_SEEN_STORAGE_KEY);
    if (raw !== lastRaw) {
      lastRaw = raw;
      last = new Set(parseSeen(raw));
    }
    return last;
  }
  return {
    read,
    markSeen(drops) {
      const keys = [...drops].map(([id, drop]) => dropKey(id, drop));
      const current = read();
      if (keys.length === current.size && keys.every((k) => current.has(k))) {
        return;
      }
      const raw = JSON.stringify({ version: 1, keys });
      const storage = getStorage();
      safeSet(storage, PRICE_DROPS_SEEN_STORAGE_KEY, raw);
      memory =
        safeGet(storage, PRICE_DROPS_SEEN_STORAGE_KEY) === raw
          ? null
          : new Set(keys);
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      function onStorage(event: StorageEvent) {
        if (event.key === null || event.key === PRICE_DROPS_SEEN_STORAGE_KEY) {
          listener();
        }
      }
      const target = typeof window === "undefined" ? undefined : window;
      target?.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(listener);
        target?.removeEventListener("storage", onStorage);
      };
    },
  };
}

export const priceDropsSeen = createDropsSeenStore();

const EMPTY_SEEN: ReadonlySet<string> = new Set();

/**
 * The header's red dot on ♡: true while «Вподобане» has a drop the buyer has not seen there.
 * While the page is open (`pageOpen`) every shown drop is marked seen.
 */
export function usePriceDropDot(pageOpen: boolean): boolean {
  const drops = usePriceDrops();
  const seen = useSyncExternalStore(
    priceDropsSeen.subscribe,
    priceDropsSeen.read,
    () => EMPTY_SEEN,
  );
  useEffect(() => {
    if (pageOpen && drops.size > 0) priceDropsSeen.markSeen(drops);
  }, [pageOpen, drops]);
  return !pageOpen && hasUnseenDrops(drops, seen);
}
