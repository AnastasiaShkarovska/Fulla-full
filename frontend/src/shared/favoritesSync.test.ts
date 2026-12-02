import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import {
  createPendingStore,
  favoritesServer,
  forgetLocalFavorites,
  listFromServer,
  queueGuestFavorites,
  syncFavorites,
  watchLocalChanges,
  type FavoritesServer,
} from "./favoritesSync";
import { createProductList, type SavedProduct } from "./productLists";
import { memoryStorage } from "./testStorage";

// «Вподобане» of a logged-in buyer lives on the server (ADR-0012). The bug of 02.12.2026: after
// «Вийти» and a new login the list was empty («0 з 100»), because the client only ever sent
// POST /api/me/favorites and never read GET /api/me/favorites back.

afterEach(() => vi.unstubAllGlobals());

const card = (id: string): SavedProduct => ({
  id,
  name: `Товар ${id}`,
  brandName: "Mint",
  priceUah: 1000,
  photoUrl: `https://cdn.example.com/${id}.jpg`,
  productUrl: `https://mint.ua/${id}`,
});

/** The backend of /api/me/favorites for one account: union, limit 100, idempotent delete. */
function fakeServer(known: readonly string[]) {
  const saved: string[] = [];
  const state = { offline: false, calls: [] as string[] };
  const check = () => {
    if (state.offline) throw new TypeError("Failed to fetch");
  };
  const server: FavoritesServer = {
    list() {
      check();
      state.calls.push("GET");
      return Promise.resolve([...saved]);
    },
    add(ids) {
      check();
      state.calls.push(`POST ${ids.join(",")}`);
      const fresh = [...new Set(ids)].filter(
        (id) => known.includes(id) && !saved.includes(id),
      );
      const added = fresh.slice(0, Math.max(0, 100 - saved.length));
      if (fresh.length > 0 && added.length === 0) {
        return Promise.reject(new ApiError(409, "FAVORITES_LIMIT_REACHED"));
      }
      saved.push(...added);
      return Promise.resolve({
        productIds: [...saved],
        skippedIds: fresh.slice(added.length),
      });
    },
    remove(id) {
      check();
      state.calls.push(`DELETE ${id}`);
      const at = saved.indexOf(id);
      if (at >= 0) saved.splice(at, 1);
      return Promise.resolve();
    },
  };
  return { server, saved, state };
}

/** One browser: its own localStorage, «Вподобане», queue and session. */
function browser(server: FavoritesServer, catalogue: readonly SavedProduct[]) {
  const storage = memoryStorage();
  const list = createProductList("test.favorites", () => storage);
  const pending = createPendingStore(() => storage);
  let loggedIn = false;
  watchLocalChanges({ list, pending, server }, () => loggedIn);
  const deps = {
    list,
    pending,
    server,
    catalogue: () => Promise.resolve(catalogue),
  };
  return {
    list,
    pending,
    ids: () => list.read().map((item) => item.id),
    like: (id: string) => list.add(card(id)),
    unlike: (id: string) => list.remove(id),
    /** Login or registration: the guest's list is queued, then synced. */
    login() {
      queueGuestFavorites(list, pending);
      loggedIn = true;
      return syncFavorites(deps);
    },
    /** A visit (page load) with the BUYER session still there. */
    open: () => syncFavorites(deps),
    logout() {
      forgetLocalFavorites(list, pending);
      loggedIn = false;
    },
  };
}

/** Lets the live sends (a chain of promises) finish. */
const sent = () => new Promise((resolve) => setTimeout(resolve, 0));

const ids = (count: number, prefix = "p") =>
  Array.from({ length: count }, (_, i) => `${prefix}${i}`);

describe("«Вподобане» of a logged-in buyer is kept on the server", () => {
  it("like → logout → login: the like is back (the bug of 02.12.2026)", async () => {
    const { server, saved } = fakeServer(["a", "b"]);
    const laptop = browser(server, [card("a"), card("b")]);
    await laptop.login();

    laptop.like("a");
    await sent();
    expect(saved).toEqual(["a"]);

    laptop.logout();
    expect(laptop.ids()).toEqual([]);

    await laptop.login();
    expect(laptop.ids()).toEqual(["a"]);
    // with the card's data from the catalogue
    expect(laptop.list.read()[0]).toMatchObject({
      name: "Товар a",
      priceUah: 1000,
    });
  });

  it("a removal stays removed across logins", async () => {
    const { server, saved } = fakeServer(["a", "b"]);
    const laptop = browser(server, [card("a"), card("b")]);
    await laptop.login();
    laptop.like("a");
    laptop.like("b");
    laptop.unlike("a");
    await sent();
    expect(saved).toEqual(["b"]);

    laptop.logout();
    await laptop.login();
    expect(laptop.ids()).toEqual(["b"]);
  });

  it("two browsers see the same list after a reload (likes and removals)", async () => {
    const { server } = fakeServer(["a", "b", "c"]);
    const catalogue = [card("a"), card("b"), card("c")];
    const laptop = browser(server, catalogue);
    const phone = browser(server, catalogue);
    await laptop.login();
    await phone.login();

    laptop.like("a");
    laptop.like("b");
    await sent();
    await phone.open();
    expect(phone.ids()).toEqual(["a", "b"]);

    phone.unlike("a");
    phone.like("c");
    await sent();
    await laptop.open();
    // «a» does not come back from the laptop's old copy
    expect(laptop.ids()).toEqual(["b", "c"]);
    expect(phone.ids()).toEqual(["b", "c"]);
  });

  it("the guest's likes join the account's: no duplicates, at most 100, the rest counted", async () => {
    const known = ids(110);
    const { server, saved } = fakeServer(known);
    const catalogue = known.map(card);
    const laptop = browser(server, catalogue);
    await laptop.login();
    ids(90).forEach(laptop.like);
    await sent();
    laptop.logout();

    // as a guest in this browser: 5 already saved, 15 new
    const guest = browser(server, catalogue);
    [...ids(90).slice(85), ...ids(105).slice(90)].forEach(guest.like);
    const { skipped } = await guest.login();

    expect(skipped).toBe(5);
    expect(saved).toHaveLength(100);
    expect(new Set(saved).size).toBe(100);
    expect(guest.ids()).toEqual(saved);
  });

  it("an account already at 100: every new guest like is counted as not fitted", async () => {
    const known = ids(102);
    const { server, saved } = fakeServer(known);
    const catalogue = known.map(card);
    const full = browser(server, catalogue);
    await full.login();
    ids(100).forEach(full.like);
    await sent();

    const guest = browser(server, catalogue);
    guest.like("p100");
    guest.like("p101");
    await expect(guest.login()).resolves.toEqual({ skipped: 2 });
    expect(saved).toHaveLength(100);
    expect(guest.ids()).toEqual(ids(100));
  });

  it("a failed request keeps the change; the next sync sends it", async () => {
    const { server, saved, state } = fakeServer(["a", "b"]);
    const laptop = browser(server, [card("a"), card("b")]);
    await laptop.login();
    laptop.like("a");
    await sent();

    state.offline = true;
    laptop.like("b");
    laptop.unlike("a");
    await sent();
    // shown here at once, waiting in the queue
    expect(laptop.ids()).toEqual(["b"]);
    expect(laptop.pending.read()).toEqual({ adds: ["b"], removes: ["a"] });
    // a sync without the server leaves the local list as it is
    await laptop.open();
    expect(laptop.ids()).toEqual(["b"]);

    state.offline = false;
    await laptop.open();
    expect(saved).toEqual(["b"]);
    expect(laptop.ids()).toEqual(["b"]);
    expect(laptop.pending.read()).toEqual({ adds: [], removes: [] });
  });

  it("a like and its undo reach the server in that order", async () => {
    const { server, saved, state } = fakeServer(["a"]);
    // The POST of the like is slow: the DELETE of the undo must wait for it.
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const slow: FavoritesServer = {
      ...server,
      add: async (list) => {
        await gate;
        return server.add(list);
      },
    };
    const laptop = browser(slow, [card("a")]);
    await laptop.login();
    laptop.like("a");
    await sent();
    laptop.unlike("a");
    await sent();
    expect(state.calls).not.toContain("DELETE a");

    release();
    await sent();
    expect(state.calls.slice(-2)).toEqual(["POST a", "DELETE a"]);
    expect(saved).toEqual([]);
  });

  it("a guest's likes are not sent", async () => {
    const { server, state } = fakeServer(["a"]);
    const guest = browser(server, [card("a")]);
    guest.like("a");
    await sent();
    expect(state.calls).toEqual([]);
  });

  it("a browser that never synced sends what it has before taking the server's list", async () => {
    const { server, saved } = fakeServer(["a", "b"]);
    saved.push("b");
    // liked while logged in before the fix: only in this browser
    const old = browser(server, [card("a"), card("b")]);
    old.like("a");
    expect(old.pending.read()).toBeNull();

    await old.open();
    expect(saved).toEqual(["b", "a"]);
    expect(old.ids()).toEqual(["b", "a"]);
    expect(old.pending.read()).toEqual({ adds: [], removes: [] });
  });
});

describe("the list shown after a sync (listFromServer)", () => {
  const none = { adds: [], removes: [] };

  it("an unpublished product (not in the catalogue) is not shown and breaks nothing", () => {
    expect(
      listFromServer(["a", "gone", "b"], [card("a"), card("b")], [], none).map(
        (item) => item.id,
      ),
    ).toEqual(["a", "b"]);
  });

  it("keeps the server's order and the catalogue's current data", () => {
    const cheaper = { ...card("a"), priceUah: 800 };
    const list = listFromServer(
      ["b", "a"],
      [cheaper, card("b")],
      [card("a")],
      none,
    );
    expect(list.map((item) => item.id)).toEqual(["b", "a"]);
    expect(list[1]?.priceUah).toBe(800);
  });

  it("without the catalogue, uses the cards this browser already has", () => {
    expect(
      listFromServer(["a", "b"], null, [card("b")], none).map(
        (item) => item.id,
      ),
    ).toEqual(["b"]);
  });

  it("queued likes stay at the end, queued removals stay removed", () => {
    const list = listFromServer(
      ["a", "b"],
      [card("a"), card("b"), card("c")],
      [card("a"), card("c")],
      { adds: ["c"], removes: ["b"] },
    );
    expect(list.map((item) => item.id)).toEqual(["a", "c"]);
  });
});

describe("the requests (api.md §2.3)", () => {
  function stubFetch(body: unknown, status = 200) {
    const fetchSpy = vi
      .fn()
      .mockResolvedValue(
        status === 204
          ? new Response(null, { status })
          : new Response(JSON.stringify(body), { status }),
      );
    vi.stubGlobal("fetch", fetchSpy);
    return () => fetchSpy.mock.calls[0] as [string, RequestInit];
  }

  it("reads GET /api/me/favorites", async () => {
    const call = stubFetch({ productIds: ["a"] });
    await expect(favoritesServer.list()).resolves.toEqual(["a"]);
    expect(call()[0]).toBe("/api/me/favorites");
  });

  it("adds with POST /api/me/favorites { productIds }", async () => {
    const call = stubFetch({ productIds: ["a"], skippedIds: [] });
    await favoritesServer.add(["a"]);
    const [path, init] = call();
    expect(path).toBe("/api/me/favorites");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ productIds: ["a"] });
  });

  it("removes with DELETE /api/me/favorites/{productId} (204)", async () => {
    const call = stubFetch(null, 204);
    await expect(favoritesServer.remove("0b9e7c52")).resolves.toBeUndefined();
    const [path, init] = call();
    expect(path).toBe("/api/me/favorites/0b9e7c52");
    expect(init.method).toBe("DELETE");
  });
});
