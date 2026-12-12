import { recordProductLike } from "./productLikes";
import { useSyncExternalStore } from "react";
import type { FeedCard, PublicCard } from "../api/types";
import {
  browserStorage,
  safeGet,
  safeRemove,
  safeSet,
  type KeyValueStorage,
} from "./storage";

/**
 * «Вподобане»: the one list of liked products, kept only in this browser (localStorage)
 * under a versioned key. A like in the swipe feed and the heart in the catalogue both add
 * here; a product is never stored twice. Tabs stay in sync through the `storage` event.
 * For a logged-in buyer the list is a copy of the server's (shared/favoritesSync.ts): every
 * add and remove made here is reported to `onLocalChange` and sent; `replace` puts the
 * server's list in without being reported back.
 */
export const FAVORITES_STORAGE_KEY = "fulla.favorites.v1";
/**
 * The old separate «Вподобане зі свайпів» list. Read only once, by `migrateSwipeFavorites`,
 * which moves its items into «Вподобане» and deletes the key.
 */
export const LEGACY_SWIPE_FAVORITES_STORAGE_KEY = "fulla.swipeFavorites.v1";

/**
 * What a list keeps of a product: only the card fields, never the whole feed card. The
 * collection (ADR-0020) is optional: items saved before it existed simply have none.
 */
export type SavedProduct = Pick<
  PublicCard,
  "id" | "name" | "brandName" | "priceUah" | "photoUrl" | "productUrl"
> &
  Pick<FeedCard, "collectionName">;

/** The details of an imported card (api.md §2.2); brand-made cards have none. */
export type ProductDetails = Pick<
  FeedCard,
  | "sizes"
  | "colors"
  | "material"
  | "description"
  | "modelKey"
  | "modelColors"
  | "oldPriceUah"
  | "discountPercent"
  | "saleEndsAt"
>;

/** A saved product with the details it has in the feed right now. */
export type DetailedProduct = SavedProduct & ProductDetails;

/**
 * The lists keep only the card fields (never sizes or stock, which change), so «Вподобане»
 * takes the details from the feed it already loads: the same product ID → its current sizes,
 * colours, material and description. A product no longer in the feed keeps only its fields.
 */
export function withCurrentDetails(
  items: readonly SavedProduct[],
  feed: readonly FeedCard[] | undefined,
): DetailedProduct[] {
  const byId = new Map((feed ?? []).map((card) => [card.id, card]));
  return items.map((item) => {
    const card = byId.get(item.id);
    if (card === undefined) return item;
    const details: ProductDetails = {};
    if (card.sizes !== undefined) details.sizes = card.sizes;
    if (card.colors !== undefined) details.colors = card.colors;
    if (card.material !== undefined) details.material = card.material;
    if (card.description !== undefined) details.description = card.description;
    // Colour switching on the open card (shared/modelColors.ts).
    if (card.modelKey !== undefined) details.modelKey = card.modelKey;
    if (card.modelColors !== undefined) details.modelColors = card.modelColors;
    // «Знижки й акції»: the brand's sale now. The list keeps the price of the like (a guest's
    // «Подешевшало», shared/priceDrops.ts); the tile shows the current one.
    if (card.oldPriceUah !== undefined) details.oldPriceUah = card.oldPriceUah;
    if (card.discountPercent !== undefined) {
      details.discountPercent = card.discountPercent;
    }
    if (card.saleEndsAt !== undefined) details.saleEndsAt = card.saleEndsAt;
    return { ...item, ...details, priceUah: card.priceUah };
  });
}

interface StoredList {
  version: 1;
  items: SavedProduct[];
}

const EMPTY: readonly SavedProduct[] = [];

function isSavedProduct(value: unknown): value is SavedProduct {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === "string" &&
    typeof item.name === "string" &&
    typeof item.brandName === "string" &&
    typeof item.priceUah === "number" &&
    typeof item.photoUrl === "string" &&
    typeof item.productUrl === "string"
  );
}

/** The stored item with only the known fields; a collection that is not text is dropped. */
function savedFields(item: SavedProduct): SavedProduct {
  return {
    id: item.id,
    name: item.name,
    brandName: item.brandName,
    priceUah: item.priceUah,
    photoUrl: item.photoUrl,
    productUrl: item.productUrl,
    ...(typeof item.collectionName === "string" && item.collectionName !== ""
      ? { collectionName: item.collectionName }
      : {}),
  };
}

/** Broken JSON, another version or a foreign shape read as an empty list. */
function parseList(raw: string | null): readonly SavedProduct[] {
  if (raw === null) return EMPTY;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      (parsed as { version?: unknown }).version !== 1
    ) {
      return EMPTY;
    }
    const items = (parsed as { items?: unknown }).items;
    return Array.isArray(items)
      ? items.filter(isSavedProduct).map(savedFields)
      : EMPTY;
  } catch {
    return EMPTY;
  }
}

/** One change the buyer made to a list in this tab. */
export type ListChange =
  { type: "add"; product: SavedProduct } | { type: "remove"; id: string };

export interface ProductList {
  readonly storageKey: string;
  /** The saved items, oldest first. The same array is returned until the data changes. */
  read(): readonly SavedProduct[];
  has(id: string): boolean;
  /** Adds a product once; the same ID again changes nothing. Returns the new list. */
  add(product: SavedProduct): readonly SavedProduct[];
  /** Removes a product by ID. Returns the new list. */
  remove(id: string): readonly SavedProduct[];
  /**
   * Puts these items in place of the whole list (the server's list, or [] after logout).
   * Subscribers are told; `onLocalChange` listeners are not (it is not the buyer's action).
   */
  replace(items: readonly SavedProduct[]): readonly SavedProduct[];
  /** Called on every `add` / `remove` in this tab that changed the list (not on `replace`). */
  onLocalChange(listener: (change: ListChange) => void): () => void;
  /** Called on every change: in this tab and, via the `storage` event, in other tabs. */
  subscribe(listener: () => void): () => void;
}

export function createProductList(
  storageKey: string,
  getStorage: () => KeyValueStorage | undefined = browserStorage,
): ProductList {
  const listeners = new Set<() => void>();
  const changeListeners = new Set<(change: ListChange) => void>();
  let lastRaw: string | null = null;
  let lastItems: readonly SavedProduct[] = EMPTY;
  // If the storage is blocked, the list still works for this page view.
  let memory: readonly SavedProduct[] | null = null;

  function read(): readonly SavedProduct[] {
    if (memory !== null) return memory;
    const raw = safeGet(getStorage(), storageKey);
    if (raw !== lastRaw) {
      lastRaw = raw;
      lastItems = parseList(raw);
    }
    return lastItems;
  }

  function write(items: readonly SavedProduct[]): readonly SavedProduct[] {
    const value: StoredList = { version: 1, items: [...items] };
    const raw = JSON.stringify(value);
    const storage = getStorage();
    safeSet(storage, storageKey, raw);
    memory = safeGet(storage, storageKey) === raw ? null : items;
    listeners.forEach((listener) => listener());
    return read();
  }

  return {
    storageKey,
    read,
    has: (id) => read().some((item) => item.id === id),
    add(product) {
      const items = read();
      if (items.some((item) => item.id === product.id)) return items;
      const saved = savedFields(product);
      const next = write([...items, saved]);
      changeListeners.forEach((listener) =>
        listener({ type: "add", product: saved }),
      );
      return next;
    },
    remove(id) {
      const items = read();
      if (!items.some((item) => item.id === id)) return items;
      const next = write(items.filter((item) => item.id !== id));
      changeListeners.forEach((listener) => listener({ type: "remove", id }));
      return next;
    },
    replace(items) {
      const seen = new Set<string>();
      const unique = items.filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      });
      return write(unique.map(savedFields));
    },
    onLocalChange(listener) {
      changeListeners.add(listener);
      return () => {
        changeListeners.delete(listener);
      };
    },
    subscribe(listener) {
      listeners.add(listener);
      function onStorage(event: StorageEvent) {
        // `key` is null when another tab cleared the whole storage.
        if (event.key === null || event.key === storageKey) listener();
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

/**
 * One-time move of the old «Вподобане зі свайпів» into «Вподобане»: items already there keep
 * their place, the rest are added after them without duplicates. The old key is deleted only
 * when every item is safely stored in «Вподобане», so nothing is lost if storage is full.
 */
export function migrateSwipeFavorites(
  getStorage: () => KeyValueStorage | undefined = browserStorage,
): void {
  const storage = getStorage();
  if (safeGet(storage, LEGACY_SWIPE_FAVORITES_STORAGE_KEY) === null) return;
  const legacy = createProductList(
    LEGACY_SWIPE_FAVORITES_STORAGE_KEY,
    getStorage,
  );
  const target = createProductList(FAVORITES_STORAGE_KEY, getStorage);
  legacy.read().forEach((product) => target.add(product));
  // A fresh reader sees only what really reached the storage.
  const stored = createProductList(FAVORITES_STORAGE_KEY, getStorage);
  if (legacy.read().every((product) => stored.has(product.id))) {
    safeRemove(storage, LEGACY_SWIPE_FAVORITES_STORAGE_KEY);
  }
}

/** «Вподобане» over a storage, after moving the old swipe list in; tests pass an in-memory one. */
export function createFavoriteList(
  getStorage: () => KeyValueStorage | undefined = browserStorage,
): ProductList {
  migrateSwipeFavorites(getStorage);
  return createProductList(FAVORITES_STORAGE_KEY, getStorage);
}

/** The app's shared «Вподобане». */
export const favoriteList = createFavoriteList();

/** What an add to «Вподобане» does: adds, finds it already there, or hits the limit. */
export type FavoriteAdd = "added" | "already" | "limit";

/**
 * Whether a product may go into «Вподобане» holding `items`: one already there is always fine
 * (nothing changes); a new one only while there are fewer than `limit` (25 guest / 100 account,
 * shared/favoritesLimit.ts).
 */
export function favoriteAddResult(
  items: readonly { id: string }[],
  id: string,
  limit: number,
): FavoriteAdd {
  if (items.some((item) => item.id === id)) return "already";
  return items.length >= limit ? "limit" : "added";
}

/**
 * Adds a product to «Вподобане»: a like in the swipe feed (swipe right or «Сподобалось»)
 * and the heart in the catalogue. Adding the same product again changes nothing; a new one
 * over the limit is not added («limit»: the caller shows FavoritesLimitDialog).
 */
export function addToFavorites(
  product: SavedProduct,
  list: ProductList = favoriteList,
  limit: number = Number.POSITIVE_INFINITY,
): FavoriteAdd {
  const result = favoriteAddResult(list.read(), product.id, limit);
  if (result === "added") {
    list.add(product);
    // «Популярне зараз» (ADR-0031 п. 6): an anonymous like, only for the real «Вподобане».
    if (list === favoriteList) recordProductLike(product.id);
  }
  return result;
}

/** What a click on the catalogue heart did. */
export type FavoriteToggle = "added" | "removed" | "limit";

/**
 * The heart on a catalogue tile: adds through `addToFavorites`, a second click removes. Over
 * the limit nothing changes («limit»: the heart stays empty, the caller shows the dialog).
 */
export function toggleFavorite(
  product: SavedProduct,
  list: ProductList = favoriteList,
  limit: number = Number.POSITIVE_INFINITY,
): FavoriteToggle {
  if (list.has(product.id)) {
    list.remove(product.id);
    return "removed";
  }
  return addToFavorites(product, list, limit) === "limit" ? "limit" : "added";
}

/** The current items of a list; re-renders on changes in this tab and in other tabs. */
export function useProductList(list: ProductList): readonly SavedProduct[] {
  return useSyncExternalStore(list.subscribe, list.read, () => EMPTY);
}
