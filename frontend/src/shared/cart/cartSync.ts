import type { QueryClient } from "@tanstack/react-query";
import type { Cart } from "../../api/types";

/**
 * Quantity changes and removals of the cart, applied to the cached cart AT ONCE (optimistic),
 * so «−» / «+» never wait for the network. No React here: the tests drive it with a real
 * QueryClient and fake timers.
 *
 * - Quantity: each click writes the new quantity, line total, brand subtotal, total and item
 *   count into the cache. The request goes `QUANTITY_DEBOUNCE_MS` after the last click of that
 *   line, with the quantity shown then (five quick clicks = one request). Requests of one line
 *   go one after another, so an older answer can never undo a newer quantity.
 * - Removal: the line leaves the cache at once; the DELETE goes now.
 * - An answer replaces the cache only when nothing newer waits; the lines that still wait keep
 *   the quantity shown. An error puts back what the line had before (the server's last word),
 *   and the error is kept for the line until its next change.
 */

/** The cart's query key (the one cache all cart views read). */
export const cartQueryKey = ["cart"] as const;

/** How long a line waits after its last click before the quantity is sent. */
export const QUANTITY_DEBOUNCE_MS = 300;

/** A line's quantity, or `null`: the line is removed. */
type Desired = number | null;

/**
 * The cart with one line changed: its quantity (null = removed), line total, the brand's
 * subtotal, the total, the item count and readiness — counted like CartService.render: only
 * the available lines are in the sums. «Зменшити до N» (a known stock reached again) makes a
 * NOT_ENOUGH_QUANTITY line available.
 */
export function withLineQuantity(
  cart: Cart,
  variantId: string,
  quantity: Desired,
): Cart {
  const groups = cart.groups
    .map((group) => {
      const items = group.items.flatMap((line) => {
        if (line.variantId !== variantId) return [line];
        if (quantity === null) return [];
        const fits =
          line.unavailableReason === "NOT_ENOUGH_QUANTITY" &&
          line.stock !== undefined &&
          quantity <= line.stock;
        const changed = {
          ...line,
          quantity,
          lineTotalUah: line.priceUah * quantity,
        };
        if (fits) {
          changed.available = true;
          delete changed.unavailableReason;
        }
        return [changed];
      });
      return {
        ...group,
        items,
        subtotalUah: items
          .filter((line) => line.available)
          .reduce((sum, line) => sum + line.lineTotalUah, 0),
      };
    })
    .filter((group) => group.items.length > 0);
  const lines = groups.flatMap((group) => group.items);
  const ok = lines.filter((line) => line.available);
  return {
    groups,
    totalUah: ok.reduce((sum, line) => sum + line.lineTotalUah, 0),
    itemCount: ok.reduce((sum, line) => sum + line.quantity, 0),
    readyForCheckout: ok.length > 0,
  };
}

/**
 * `current` with the line of `variantId` put back as `before` had it (same brand, same place;
 * the brand comes back too if it had gone), sums counted again. A line already there stays.
 */
export function withLineRestored(
  current: Cart,
  before: Cart,
  variantId: string,
): Cart {
  const groupBefore = before.groups.find((group) =>
    group.items.some((line) => line.variantId === variantId),
  );
  const lineBefore = groupBefore?.items.find((l) => l.variantId === variantId);
  if (groupBefore === undefined || lineBefore === undefined) return current;
  if (
    current.groups.some((g) => g.items.some((l) => l.variantId === variantId))
  )
    return current;
  const index = groupBefore.items.indexOf(lineBefore);
  const exists = current.groups.some(
    (g) => g.brandName === groupBefore.brandName,
  );
  const groups = exists
    ? current.groups.map((group) => {
        if (group.brandName !== groupBefore.brandName) return group;
        const items = [...group.items];
        items.splice(Math.min(index, items.length), 0, lineBefore);
        return { ...group, items };
      })
    : (() => {
        const at = before.groups.indexOf(groupBefore);
        const list = [...current.groups];
        list.splice(Math.min(at, list.length), 0, {
          ...groupBefore,
          items: [lineBefore],
        });
        return list;
      })();
  // Count the sums again through the one rule (the restored quantity is unchanged).
  return withLineQuantity(
    { ...current, groups },
    variantId,
    lineBefore.quantity,
  );
}

/** What the sync sends; the cart answers replace the cache (cartApi's requests). */
export interface CartRequests {
  setQuantity: (variantId: string, quantity: number) => Promise<Cart>;
  remove: (variantId: string) => Promise<Cart>;
}

interface LineState {
  /** What the buyer last asked for (null = removed). */
  desired: Desired;
  /** The debounce of the next quantity request. */
  timer?: ReturnType<typeof setTimeout>;
  /** The requests of this line, one after another. */
  chain: Promise<unknown>;
  /** Requests of this line not answered yet (+ one waiting in the debounce). */
  pending: number;
  /** The line as the server last confirmed it (for the rollback); null = not in the cart. */
  confirmed: Desired;
  /** The cart just before the line was removed (to put it back on an error). */
  beforeRemoval?: Cart;
}

export interface CartSync {
  /** «−» / «+»: shows `quantity` now, sends it after the debounce. */
  setQuantity(variantId: string, quantity: number): void;
  /** «Видалити» confirmed: the line leaves now; the DELETE goes now. */
  remove(variantId: string): void;
  /** The last error of a line (cleared by its next change), or undefined. */
  errorOf(variantId: string): unknown;
  /** Called after every change of the errors (useSyncExternalStore). */
  subscribe(listener: () => void): () => void;
  /** Sends every waiting quantity now (tests; leaving the page). */
  flush(): void;
}

export function createCartSync(
  client: QueryClient,
  requests: CartRequests,
  delayMs = QUANTITY_DEBOUNCE_MS,
): CartSync {
  const lines = new Map<string, LineState>();
  const errors = new Map<string, unknown>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());

  const cached = () => client.getQueryData<Cart>(cartQueryKey);
  const write = (cart: Cart) => client.setQueryData(cartQueryKey, cart);

  const quantityIn = (cart: Cart | undefined, variantId: string): Desired =>
    cart?.groups
      .flatMap((group) => group.items)
      .find((line) => line.variantId === variantId)?.quantity ?? null;

  const lineOf = (variantId: string): LineState => {
    let line = lines.get(variantId);
    if (line === undefined) {
      line = {
        desired: quantityIn(cached(), variantId),
        chain: Promise.resolve(),
        pending: 0,
        confirmed: quantityIn(cached(), variantId),
      };
      lines.set(variantId, line);
    }
    return line;
  };

  /** The server's cart with the lines that still wait shown as the buyer left them. */
  const withWaiting = (server: Cart): Cart => {
    let cart = server;
    for (const [variantId, line] of lines) {
      if (line.pending > 0 && quantityIn(cart, variantId) !== null) {
        cart = withLineQuantity(cart, variantId, line.desired);
      }
    }
    return cart;
  };

  const clearError = (variantId: string) => {
    if (errors.delete(variantId)) notify();
  };

  /** Runs one request of a line after the ones before it; settles the cache and errors. */
  const enqueue = (
    variantId: string,
    send: () => Promise<Cart> | null,
  ): void => {
    const line = lineOf(variantId);
    line.chain = line.chain.then(async () => {
      try {
        const request = send();
        if (request === null) {
          // Nothing new to send (back where the server already is).
          line.pending -= 1;
          return;
        }
        const server = await request;
        line.pending -= 1;
        line.confirmed = quantityIn(server, variantId);
        write(withWaiting(server));
      } catch (error) {
        line.pending -= 1;
        // A newer change of this line still waits: it will settle the line itself.
        if (line.pending > 0) return;
        line.desired = line.confirmed;
        const current = cached();
        if (current !== undefined && line.confirmed !== null) {
          write(
            quantityIn(current, variantId) === null
              ? line.beforeRemoval === undefined
                ? current
                : withLineQuantity(
                    withLineRestored(current, line.beforeRemoval, variantId),
                    variantId,
                    line.confirmed,
                  )
              : withLineQuantity(current, variantId, line.confirmed),
          );
        }
        line.beforeRemoval = undefined;
        errors.set(variantId, error);
        notify();
      } finally {
        // Nothing of this line waits any more: forget it (the next click reads the cache).
        if (line.pending === 0 && line.timer === undefined) {
          lines.delete(variantId);
        }
      }
    });
  };

  const sendQuantity = (variantId: string) => {
    const line = lineOf(variantId);
    line.timer = undefined;
    // The quantity shown when the request really goes (a later click may have changed it).
    enqueue(variantId, () =>
      line.desired === null || line.desired === line.confirmed
        ? null
        : requests.setQuantity(variantId, line.desired),
    );
  };

  return {
    setQuantity(variantId, quantity) {
      const current = cached();
      if (current === undefined || quantityIn(current, variantId) === null)
        return;
      const line = lineOf(variantId);
      clearError(variantId);
      // A cart request on its way must not overwrite this change when it lands.
      void client.cancelQueries({ queryKey: cartQueryKey });
      line.desired = quantity;
      write(withLineQuantity(current, variantId, quantity));
      if (line.timer === undefined) line.pending += 1;
      else clearTimeout(line.timer);
      line.timer = setTimeout(() => sendQuantity(variantId), delayMs);
    },

    remove(variantId) {
      const current = cached();
      if (current === undefined) return;
      const line = lineOf(variantId);
      clearError(variantId);
      void client.cancelQueries({ queryKey: cartQueryKey });
      if (line.timer !== undefined) {
        // The waiting quantity is not sent: the line goes anyway.
        clearTimeout(line.timer);
        line.timer = undefined;
        line.pending -= 1;
      }
      line.desired = null;
      line.beforeRemoval = current;
      write(withLineQuantity(current, variantId, null));
      line.pending += 1;
      enqueue(variantId, () => requests.remove(variantId));
    },

    errorOf: (variantId) => errors.get(variantId),

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    flush() {
      for (const [variantId, line] of lines) {
        if (line.timer !== undefined) {
          clearTimeout(line.timer);
          sendQuantity(variantId);
        }
      }
    },
  };
}
