import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FeedCard, FeedResponse } from "../../api/types";
import { feedQueryKey } from "../../shared/feedQuery";
import { CatalogPage } from "./CatalogPage";
import { appendBySeed, shuffleBySeed, spreadBrands } from "./catalog";

vi.mock("../../shared/reveal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../shared/reveal")>()),
  useReveal: () => () => undefined,
}));

const card = (id: string): FeedCard => ({
  id,
  name: `Товар ${id}`,
  brandName: `Бренд ${id.charAt(0)}`,
  priceUah: 1000,
  photoUrl: "https://img.example/x.jpg",
  productUrl: "https://brand.example/x",
});

const ids = (cards: readonly { id: string }[]) => cards.map((c) => c.id);

function catalogue(data: FeedResponse, url = "/") {
  const client = new QueryClient();
  client.setQueryData(feedQueryKey, data);
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <CatalogPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("appendBySeed: later pages never move the tiles already arranged", () => {
  const first = ["a1", "b1", "c1", "a2", "b2"].map(card);
  const later = ["c2", "a3", "b3"].map(card);

  it("keeps the first page's order and puts the new cards after it, shuffled by the seed", () => {
    const shown = appendBySeed([], first, 7);
    const grown = appendBySeed(shown, [...first, ...later], 7);

    expect(ids(shown)).toEqual(ids(spreadBrands(shuffleBySeed(first, 7))));
    expect(ids(grown).slice(0, 5)).toEqual(ids(shown));
    expect([...ids(grown).slice(5)].sort()).toEqual(ids(later).sort());
  });

  it("the next page with the same seed: no card twice, none lost, the same order every time", () => {
    const pages = [first, later, ["a4", "c3", "b4", "a5"].map(card)];
    const load = (seed: number) => {
      let shown: ReturnType<typeof card>[] = [];
      let fetched: ReturnType<typeof card>[] = [];
      for (const next of pages) {
        fetched = [...fetched, ...next];
        shown = appendBySeed(shown, fetched, seed);
      }
      return ids(shown);
    };
    const all = pages.flat().map((c) => c.id);
    expect(load(7)).toHaveLength(all.length);
    expect(new Set(load(7)).size).toBe(all.length);
    expect([...load(7)].sort()).toEqual([...all].sort());
    // Same seed (scrolling, «Показати ще»): the same order; a reload's new seed: another one.
    expect(load(7)).toEqual(load(7));
    const orders = new Set([1, 2, 3, 4, 5].map((seed) => load(seed).join()));
    expect(orders.size).toBeGreaterThan(1);
  });

  it("drops a card that is no longer there and takes the fresh data of the others", () => {
    const shown = appendBySeed([], first, 7);
    const renamed = { ...card("b1"), name: "Нова назва" };
    const next = appendBySeed(
      shown,
      [renamed, ...first.filter((c) => c.id !== "b1" && c.id !== "a2")],
      7,
    );

    expect(ids(next)).toEqual(ids(shown).filter((id) => id !== "a2"));
    expect(next.find((c) => c.id === "b1")?.name).toBe("Нова назва");
  });
});

describe("the catalogue while the rest of the pages arrive", () => {
  const items = ["a1", "b1", "c1"].map(card);

  it("shows the server's total and a quiet progress line; the cards wait for the whole set", () => {
    const html = catalogue({ items, total: 2741, complete: false });

    expect(html).toContain("2741 товар");
    expect(html).toMatch(/role="status"[^>]*>Завантажуємо каталог: 3 з 2741…</);
    // No order chosen: the random order shows the cards already in, the rest go after them.
    expect(html).toContain("Товар a1");
    // A chosen order waits for the whole set (never «the cheapest of the first page»).
    const sorted = catalogue(
      { items, total: 2741, complete: false },
      "/?sort=price_asc",
    );
    expect(sorted).not.toContain("Товар a1");
  });

  it("once every page is in: no progress line, the count of the cards", () => {
    const html = catalogue({ items, total: 3, complete: true });

    expect(html).not.toContain("Завантажуємо каталог");
    expect(html).toContain("3 товари");
  });
});
