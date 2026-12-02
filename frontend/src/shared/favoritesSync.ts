import { useEffect } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { apiDelete, apiGet, apiPost } from "../api/client";
import type { FavoritesMergeResponse, FavoritesResponse } from "../api/types";
import { errorCodeOf } from "./errors";
import { FEED_STALE_MS, feedQueryKey, loadFeed } from "./feedQuery";
import {
  favoriteList,
  type ProductList,
  type SavedProduct,
} from "./productLists";
import { useSession } from "./session";
import {
  browserStorage,
  safeGet,
  safeSet,
  type KeyValueStorage,
} from "./storage";

/**
 * «Вподобане» of a logged-in buyer, kept on the server (ADR-0012, api.md §2.3). The browser's
 * list (shared/productLists.ts) is a copy that the pages read:
 *
 * - every like / removal made while logged in goes to the server at once (POST / DELETE
 *   /api/me/favorites); until it has arrived it waits in a small queue in localStorage, so a
 *   failed request is not lost — the next sync sends it again;
 * - a sync (after login or registration, and on every visit with a BUYER session) sends the
 *   queue, reads GET /api/me/favorites and puts that list in place of the local one. The
 *   server keeps only IDs: the cards come from the catalogue feed (every Published card);
 *   a product that is no longer in it (unpublished) is simply not shown;
 * - logout empties the local list and the queue; the server keeps everything.
 */

/** The queue of changes not yet on the server (this browser only). */
export const FAVORITES_PENDING_KEY = "fulla.favorites.pending.v1";

export interface PendingChanges {
  /** Liked here, not yet confirmed by the server. */
  adds: string[];
  /** Removed here, not yet confirmed by the server. */
  removes: string[];
}

export interface PendingStore {
  /** null: never written in this browser (everything local counts as not sent yet). */
  read(): PendingChanges | null;
  add(id: string): void;
  remove(id: string): void;
  /** Every local product becomes a change to send (the guest's list at login). */
  addAll(ids: readonly string[]): void;
  /** These changes have reached the server (or can never be sent). */
  settle(kind: keyof PendingChanges, ids: readonly string[]): void;
  /** Logout: nothing left to send. */
  clear(): void;
}

function parsePending(raw: string | null): PendingChanges | null {
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { version, adds, removes } = parsed as Record<string, unknown>;
    if (version !== 1) return null;
    const ids = (value: unknown) =>
      Array.isArray(value)
        ? value.filter((id): id is string => typeof id === "string")
        : [];
    return { adds: ids(adds), removes: ids(removes) };
  } catch {
    return null;
  }
}

export function createPendingStore(
  getStorage: () => KeyValueStorage | undefined = browserStorage,
): PendingStore {
  // If the storage is blocked, the queue still works for this page view.
  let memory: PendingChanges | null = null;

  function read(): PendingChanges | null {
    return memory ?? parsePending(safeGet(getStorage(), FAVORITES_PENDING_KEY));
  }

  function write(changes: PendingChanges): void {
    const raw = JSON.stringify({ version: 1, ...changes });
    const storage = getStorage();
    safeSet(storage, FAVORITES_PENDING_KEY, raw);
    memory = safeGet(storage, FAVORITES_PENDING_KEY) === raw ? null : changes;
  }

  const current = () => read() ?? { adds: [], removes: [] };
  const without = (ids: readonly string[], id: string) =>
    ids.filter((other) => other !== id);

  return {
    read,
    add(id) {
      const { adds, removes } = current();
      write({
        adds: [...without(adds, id), id],
        removes: without(removes, id),
      });
    },
    remove(id) {
      const { adds, removes } = current();
      write({
        adds: without(adds, id),
        removes: [...without(removes, id), id],
      });
    },
    addAll(ids) {
      const { adds, removes } = current();
      const fresh = ids.filter((id) => !adds.includes(id));
      write({
        adds: [...adds, ...fresh],
        removes: removes.filter((id) => !ids.includes(id)),
      });
    },
    settle(kind, ids) {
      const changes = current();
      write({
        ...changes,
        [kind]: changes[kind].filter((id) => !ids.includes(id)),
      });
    },
    clear() {
      write({ adds: [], removes: [] });
    },
  };
}

/** The three calls of /api/me/favorites. */
export interface FavoritesServer {
  list(): Promise<string[]>;
  add(ids: string[]): Promise<FavoritesMergeResponse>;
  remove(id: string): Promise<void>;
}

export const favoritesServer: FavoritesServer = {
  list: () =>
    apiGet<FavoritesResponse>("/api/me/favorites").then(
      (answer) => answer.productIds,
    ),
  add: (ids) =>
    apiPost<FavoritesMergeResponse>("/api/me/favorites", { productIds: ids }),
  remove: (id) =>
    apiDelete<void>(`/api/me/favorites/${encodeURIComponent(id)}`),
};

export interface SyncDeps {
  list: ProductList;
  pending: PendingStore;
  server: FavoritesServer;
  /** The cards of the catalogue (every Published card); null when they can't be loaded. */
  catalogue: () => Promise<readonly SavedProduct[] | null>;
}

/**
 * Sends the queue: the likes in one POST (idempotent union; the ones over the limit of 100 are
 * dropped and counted), then one DELETE per removal. A request that fails leaves its changes in
 * the queue for the next time. Returns how many likes did not fit.
 */
export async function sendPending({
  list,
  pending,
  server,
}: Pick<SyncDeps, "list" | "pending" | "server">): Promise<number> {
  const changes = pending.read() ?? {
    // Never synced in this browser: everything local is still to send.
    adds: list.read().map((item) => item.id),
    removes: [],
  };
  let skipped = 0;
  if (changes.adds.length > 0) {
    const adds = changes.adds;
    try {
      const answer = await server.add(adds);
      skipped = answer.skippedIds.length;
      pending.settle("adds", adds);
    } catch (error) {
      // Already full with other products: none of these can be added.
      if (errorCodeOf(error) === "FAVORITES_LIMIT_REACHED") {
        skipped = adds.length;
        pending.settle("adds", adds);
      } else if (pending.read() === null) {
        pending.addAll(adds);
      }
    }
  }
  // Nothing to send in a browser that never synced: remember that it now has.
  if (changes.adds.length === 0 && pending.read() === null) pending.clear();
  for (const id of changes.removes) {
    try {
      await server.remove(id);
      pending.settle("removes", [id]);
    } catch {
      // Stays in the queue.
    }
  }
  return skipped;
}

/**
 * The local list after a sync: the server's IDs in its order (oldest like first) with their
 * current cards from the catalogue — or, if the catalogue could not be loaded, the cards this
 * browser already has; IDs without a card (unpublished products) are left out. Likes still in
 * the queue stay at the end, removals still in the queue stay removed.
 */
export function listFromServer(
  serverIds: readonly string[],
  catalogue: readonly SavedProduct[] | null,
  local: readonly SavedProduct[],
  pending: PendingChanges,
): SavedProduct[] {
  const cards = new Map(
    (catalogue ?? local).map((card) => [card.id, card] as const),
  );
  const removed = new Set(pending.removes);
  const onServer = new Set(serverIds);
  const fromServer = serverIds
    .filter((id) => !removed.has(id))
    .map((id) => cards.get(id))
    .filter((card): card is SavedProduct => card !== undefined);
  const notSentYet = local.filter(
    (item) => pending.adds.includes(item.id) && !onServer.has(item.id),
  );
  return [...fromServer, ...notSentYet];
}

/**
 * One sync: send the queue, read the server's list, show it. If the list can't be read, the
 * local one stays as it is. Returns how many guest likes did not fit under the limit.
 */
export async function syncFavorites(
  deps: SyncDeps,
): Promise<{ skipped: number }> {
  const skipped = await sendPending(deps);
  let ids: string[];
  try {
    ids = await deps.server.list();
  } catch {
    return { skipped };
  }
  const catalogue = await deps.catalogue().catch(() => null);
  deps.list.replace(
    listFromServer(ids, catalogue, deps.list.read(), {
      adds: [],
      removes: [],
      ...deps.pending.read(),
    }),
  );
  return { skipped };
}

/** Every Published card, from the cached feed (waits for all pages if they are still coming). */
export async function catalogueCards(
  client: QueryClient,
): Promise<readonly SavedProduct[]> {
  const query = { queryKey: feedQueryKey, queryFn: () => loadFeed(client) };
  let feed = await client.fetchQuery({ ...query, staleTime: FEED_STALE_MS });
  // A first read still adding pages: wait for the same read to finish.
  if (feed.complete === false) {
    feed = await client.fetchQuery({ ...query, staleTime: 0 });
  }
  return feed.items;
}

/** The app's queue of «Вподобане» changes. */
export const favoritesPending = createPendingStore();

/** The sync of the app: the shared list, the queue, the real server and the feed. */
export function appSyncDeps(client: QueryClient): SyncDeps {
  return {
    list: favoriteList,
    pending: favoritesPending,
    server: favoritesServer,
    catalogue: () => catalogueCards(client),
  };
}

/**
 * Live sync while a buyer is logged in: each add / remove in this tab is queued and sent. The
 * sends run one after another, so a like and its undo reach the server in that order. Returns
 * a function that stops it. `isLoggedIn` is read at the moment of the change.
 */
export function watchLocalChanges(
  deps: Pick<SyncDeps, "list" | "pending" | "server">,
  isLoggedIn: () => boolean,
): () => void {
  let sending: Promise<unknown> = Promise.resolve();
  return deps.list.onLocalChange((change) => {
    if (!isLoggedIn()) return;
    if (change.type === "add") deps.pending.add(change.product.id);
    else deps.pending.remove(change.id);
    sending = sending.then(() => sendPending(deps)).catch(() => undefined);
  });
}

let buyerLoggedIn = false;
watchLocalChanges(
  { list: favoriteList, pending: favoritesPending, server: favoritesServer },
  () => buyerLoggedIn,
);

let syncing: Promise<{ skipped: number }> | null = null;

/**
 * The app's sync; a call while one is running joins it (the login's sync and the visit's sync
 * then share one answer, so the count of likes that did not fit is not lost).
 */
export function syncAppFavorites(
  client: QueryClient,
): Promise<{ skipped: number }> {
  syncing ??= syncFavorites(appSyncDeps(client)).finally(() => {
    syncing = null;
  });
  return syncing;
}

/**
 * Rendered once (Layout): with a BUYER session, every visit syncs «Вподобане» with the server,
 * and every like / removal is sent at once.
 */
export function useFavoritesSync(): void {
  const client = useQueryClient();
  const isBuyer = useSession().data?.accountType === "BUYER";
  useEffect(() => {
    buyerLoggedIn = isBuyer;
    if (isBuyer) void syncAppFavorites(client);
  }, [isBuyer, client]);
}

/**
 * After login or registration (ADR-0012, US-02 S1, US-03 S1): the guest's likes in this browser
 * join the account's (union, no duplicates, at most 100), then the server's list is shown.
 * Call it before the session query learns about the login, so the visit's sync can't replace
 * the guest's list first.
 */
export function queueGuestFavorites(
  list: ProductList = favoriteList,
  pending: PendingStore = favoritesPending,
): void {
  pending.addAll(list.read().map((item) => item.id));
}

/** Logout: the local list and the queue are emptied; the server keeps the list. */
export function forgetLocalFavorites(
  list: ProductList = favoriteList,
  pending: PendingStore = favoritesPending,
): void {
  list.replace([]);
  pending.clear();
}
