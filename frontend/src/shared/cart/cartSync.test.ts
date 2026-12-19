import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import type { Cart, CartLine } from "../../api/types";
import {
  cartQueryKey,
  createCartSync,
  QUANTITY_DEBOUNCE_MS,
  withLineQuantity,
  withLineRestored,
} from "./cartSync";

function line(id: string, quantity: number, priceUah = 1000): CartLine {
  return {
    variantId: id,
    productId: `p-${id}`,
    name: `Товар ${id}`,
    brandName: id.startsWith("a") ? "A" : "B",
    photoUrl: null,
    productUrl: `https://brand.example/${id}`,
    size: "M",
    color: "",
    priceUah,
    quantity,
    lineTotalUah: priceUah * quantity,
    available: true,
  };
}

/** A cart counted like CartService.render (lines without a problem in the sums). */
function cartOf(lines: CartLine[]): Cart {
  const brands = [...new Set(lines.map((l) => l.brandName))];
  const empty: Cart = {
    groups: brands.map((brandName) => ({
      brandName,
      items: lines.filter((l) => l.brandName === brandName),
      subtotalUah: 0,
    })),
    totalUah: 0,
    itemCount: 0,
    readyForCheckout: false,
  };
  // The one counting rule: «change» a line to its own quantity.
  return lines.length === 0
    ? empty
    : withLineQuantity(empty, lines[0]!.variantId, lines[0]!.quantity);
}

const quantityOf = (cart: Cart | undefined, id: string) =>
  cart?.groups.flatMap((g) => g.items).find((l) => l.variantId === id)
    ?.quantity;

/**
 * The server: a cart in memory, answering each request when the test says so (`answer`), or
 * at once (`auto`). Keeps every request in order.
 */
function fakeServer(initial: CartLine[]) {
  let lines = initial.map((l) => ({ ...l }));
  const calls: string[] = [];
  const waiting: { settle: () => void }[] = [];
  let auto = true;
  let failNext: unknown = null;

  const respond = (apply: () => void): Promise<Cart> =>
    new Promise((resolve, reject) => {
      const settle = () => {
        if (failNext !== null) {
          const error = failNext;
          failNext = null;
          reject(error);
          return;
        }
        apply();
        resolve(cartOf(lines));
      };
      if (auto) settle();
      else waiting.push({ settle });
    });

  return {
    requests: {
      setQuantity: (variantId: string, quantity: number) => {
        calls.push(`PATCH ${variantId} ${quantity}`);
        return respond(() => {
          lines = lines.map((l) =>
            l.variantId === variantId
              ? { ...l, quantity, lineTotalUah: l.priceUah * quantity }
              : l,
          );
        });
      },
      remove: (variantId: string) => {
        calls.push(`DELETE ${variantId}`);
        return respond(() => {
          lines = lines.filter((l) => l.variantId !== variantId);
        });
      },
    },
    calls,
    quantity: (id: string) => lines.find((l) => l.variantId === id)?.quantity,
    hold: () => {
      auto = false;
    },
    /** Answers the oldest request still waiting. */
    answer: () => waiting.shift()?.settle(),
    failNext: (error: unknown) => {
      failNext = error;
    },
  };
}

function setup(lines: CartLine[]) {
  const client = new QueryClient();
  client.setQueryData(cartQueryKey, cartOf(lines));
  const server = fakeServer(lines);
  const sync = createCartSync(client, server.requests);
  const cart = () => client.getQueryData<Cart>(cartQueryKey);
  return { client, server, sync, cart };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("cart quantity: optimistic", () => {
  it("the quantity, line total, brand subtotal, total and count change at once", () => {
    const { sync, cart, server } = setup([line("a1", 2), line("b1", 1, 500)]);
    sync.setQuantity("a1", 3);

    const now = cart();
    expect(quantityOf(now, "a1")).toBe(3);
    const a = now?.groups.find((g) => g.brandName === "A");
    expect(a?.items[0]?.lineTotalUah).toBe(3000);
    expect(a?.subtotalUah).toBe(3000);
    expect(now?.totalUah).toBe(3500);
    expect(now?.itemCount).toBe(4);
    // Nothing sent yet: the request waits for the debounce.
    expect(server.calls).toEqual([]);
  });

  it("five quick «−» from 6: the number follows each click, the server gets one 1", async () => {
    const { sync, cart, server } = setup([line("a1", 6)]);
    for (let q = 5; q >= 1; q -= 1) {
      sync.setQuantity("a1", q);
      expect(quantityOf(cart(), "a1")).toBe(q);
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(server.calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(QUANTITY_DEBOUNCE_MS);
    expect(server.calls).toEqual(["PATCH a1 1"]);
    expect(server.quantity("a1")).toBe(1);
    expect(quantityOf(cart(), "a1")).toBe(1);
  });

  it("10 «+», a pause, 10 «−», a pause: each click shows at once, one request per pause", async () => {
    const { sync, cart, server } = setup([{ ...line("a1", 1), stock: 20 }]);
    for (let q = 2; q <= 11; q += 1) {
      sync.setQuantity("a1", q);
      expect(quantityOf(cart(), "a1")).toBe(q);
      await vi.advanceTimersByTimeAsync(50);
    }
    await vi.advanceTimersByTimeAsync(QUANTITY_DEBOUNCE_MS);
    expect(server.calls).toEqual(["PATCH a1 11"]);

    for (let q = 10; q >= 1; q -= 1) {
      sync.setQuantity("a1", q);
      expect(quantityOf(cart(), "a1")).toBe(q);
      await vi.advanceTimersByTimeAsync(50);
    }
    await vi.advanceTimersByTimeAsync(QUANTITY_DEBOUNCE_MS);
    expect(server.calls).toEqual(["PATCH a1 11", "PATCH a1 1"]);
    expect(server.quantity("a1")).toBe(1);
  });

  it("10 «+» and 10 «−» without a pause: back where the server is, so nothing is sent", async () => {
    const { sync, server } = setup([{ ...line("a1", 1), stock: 20 }]);
    for (let q = 2; q <= 11; q += 1) sync.setQuantity("a1", q);
    for (let q = 10; q >= 1; q -= 1) sync.setQuantity("a1", q);
    await vi.advanceTimersByTimeAsync(QUANTITY_DEBOUNCE_MS);
    expect(server.calls).toEqual([]);
  });

  it("a refused change goes back to the previous quantity and keeps the error", async () => {
    const { sync, cart, server } = setup([line("a1", 2)]);
    const refused = new ApiError(409, "OUT_OF_STOCK");
    server.failNext(refused);
    sync.setQuantity("a1", 3);
    expect(quantityOf(cart(), "a1")).toBe(3);

    await vi.advanceTimersByTimeAsync(QUANTITY_DEBOUNCE_MS);
    expect(quantityOf(cart(), "a1")).toBe(2);
    expect(cart()?.totalUah).toBe(2000);
    expect(sync.errorOf("a1")).toBe(refused);

    // The next change clears it.
    sync.setQuantity("a1", 1);
    expect(sync.errorOf("a1")).toBeUndefined();
  });

  it("requests of a line go one after another; an older answer never undoes a newer click", async () => {
    const { sync, cart, server } = setup([line("a1", 1)]);
    server.hold();
    sync.setQuantity("a1", 2);
    await vi.advanceTimersByTimeAsync(QUANTITY_DEBOUNCE_MS);
    expect(server.calls).toEqual(["PATCH a1 2"]);

    // While «2» is on its way: two more clicks.
    sync.setQuantity("a1", 3);
    sync.setQuantity("a1", 4);
    await vi.advanceTimersByTimeAsync(QUANTITY_DEBOUNCE_MS);
    // The next request waits for the first answer.
    expect(server.calls).toEqual(["PATCH a1 2"]);

    server.answer(); // the server says 2...
    await vi.advanceTimersByTimeAsync(0);
    expect(quantityOf(cart(), "a1")).toBe(4); // ...but the buyer's 4 stays
    expect(server.calls).toEqual(["PATCH a1 2", "PATCH a1 4"]);

    server.answer();
    await vi.advanceTimersByTimeAsync(0);
    expect(server.quantity("a1")).toBe(4);
    expect(quantityOf(cart(), "a1")).toBe(4);
  });

  it("back to the server's quantity before the debounce: no request at all", async () => {
    const { sync, server } = setup([line("a1", 2)]);
    sync.setQuantity("a1", 3);
    sync.setQuantity("a1", 2);
    await vi.advanceTimersByTimeAsync(QUANTITY_DEBOUNCE_MS);
    expect(server.calls).toEqual([]);
  });

  it("«Зменшити до N»: a known stock reached again makes the line available, it counts again", () => {
    const short = {
      ...line("a1", 3),
      stock: 1,
      available: false,
      unavailableReason: "NOT_ENOUGH_QUANTITY" as const,
    };
    const cart = withLineQuantity(cartOf([short]), "a1", 1);
    expect(cart.groups[0]?.items[0]?.available).toBe(true);
    expect(cart.groups[0]?.items[0]?.unavailableReason).toBeUndefined();
    expect(cart.totalUah).toBe(1000);
    expect(cart.readyForCheckout).toBe(true);
  });

  it("an unavailable line stays out of the sums; one available line is enough to order", () => {
    const withdrawn = {
      ...line("b1", 1),
      available: false,
      unavailableReason: "WITHDRAWN" as const,
    };
    const cart = withLineQuantity(cartOf([line("a1", 1), withdrawn]), "a1", 2);
    expect(cart.itemCount).toBe(2);
    expect(cart.readyForCheckout).toBe(true);
    const none = withLineQuantity(
      cartOf([line("a1", 1), withdrawn]),
      "a1",
      null,
    );
    expect(none.totalUah).toBe(0);
    expect(none.readyForCheckout).toBe(false);
  });
});

describe("cart removal: optimistic", () => {
  it("the line leaves at once, the DELETE goes now; its brand goes when empty", async () => {
    const { sync, cart, server } = setup([line("a1", 1), line("b1", 2)]);
    sync.remove("a1");
    expect(quantityOf(cart(), "a1")).toBeUndefined();
    expect(cart()?.groups.map((g) => g.brandName)).toEqual(["B"]);
    expect(cart()?.totalUah).toBe(2000);
    await vi.advanceTimersByTimeAsync(0);
    expect(server.calls).toEqual(["DELETE a1"]);
  });

  it("a refused removal puts the line back in its place, with the error", async () => {
    const { sync, cart, server } = setup([
      line("a1", 1),
      line("a2", 2),
      line("b1", 1),
    ]);
    const refused = new ApiError(503, "SERVICE_UNAVAILABLE");
    server.failNext(refused);
    sync.remove("a1");
    await vi.advanceTimersByTimeAsync(0);
    const back = cart();
    expect(back?.groups[0]?.items.map((l) => l.variantId)).toEqual([
      "a1",
      "a2",
    ]);
    expect(back?.totalUah).toBe(4000);
    expect(sync.errorOf("a1")).toBe(refused);
  });

  it("a waiting quantity of the removed line is never sent", async () => {
    const { sync, server } = setup([line("a1", 3)]);
    sync.setQuantity("a1", 2);
    sync.remove("a1");
    await vi.advanceTimersByTimeAsync(QUANTITY_DEBOUNCE_MS);
    expect(server.calls).toEqual(["DELETE a1"]);
  });

  it("withLineRestored brings back a brand that had gone, in its place", () => {
    const before = cartOf([line("a1", 1), line("b1", 1)]);
    const after = withLineQuantity(before, "a1", null);
    const restored = withLineRestored(after, before, "a1");
    expect(restored.groups.map((g) => g.brandName)).toEqual(["A", "B"]);
    expect(restored.totalUah).toBe(2000);
  });
});
