import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FeedCard } from "../../api/types";
import { recordProductLike } from "../../shared/productLikes";
import { memoryStorage } from "../../shared/testStorage";
import { CollectionFace } from "./CollectionCard";
import { FeedPage, feedQueryKey, reasonHints } from "./FeedPage";
import { feedSignalsKey } from "./feedSignals";
import { emptyProgress, feedReducer } from "./queue";
import { EMPTY_MEMORY, parseMemory, recordSwipe } from "./swipeMemory";

vi.mock("../../shared/reveal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../shared/reveal")>()),
  useReveal: () => () => undefined,
}));

beforeEach(() => {
  vi.spyOn(Math, "random").mockReturnValue(0.5);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const card = (id: string, extra: Partial<FeedCard> = {}): FeedCard => ({
  id,
  name: `Товар ${id}`,
  brandName: "MINT",
  priceUah: 1200,
  photoUrl: `https://img.example/${id}.jpg`,
  productUrl: "https://brand.example/x",
  ...extra,
});

describe("why a card is there (п. 9)", () => {
  it("at most two hints, one next to «Під тебе», in a fixed order", () => {
    expect(reasonHints(["newBrand", "popular", "new", "cold"], false)).toEqual([
      "cold",
      "new",
    ]);
    expect(reasonHints(["forYou", "popular", "new"], true)).toEqual(["new"]);
    expect(reasonHints([], false)).toEqual([]);
  });

  it("the feed shows «Новинка» and «Популярне» over a card that is both", () => {
    // «Новинка» is the server's isNew (ADR-0036): first published within the last 14 days.
    const now = Date.now();
    const fresh = card("n1", {
      publishedAt: new Date(now).toISOString(),
      isNew: true,
      firstPublishedAt: new Date(now).toISOString(),
      newUntil: new Date(now + 14 * 24 * 60 * 60 * 1000).toISOString(),
    });
    const monthAgo = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();
    const older = ["o1", "o2"].map((id) =>
      card(id, {
        brandName: "GUNIA",
        publishedAt: monthAgo,
        isNew: false,
        firstPublishedAt: monthAgo,
      }),
    );
    const client = new QueryClient();
    client.setQueryData(feedQueryKey, { items: [fresh, ...older] });
    client.setQueryData(feedSignalsKey("all"), {
      season: "WINTER",
      weather: null,
      rain: false,
      popular: [{ productId: "n1", likes: 9 }],
    });
    const html = renderToString(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/feed"]}>
          <FeedPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(html).toContain(">Новинка<");
    expect(html).toContain(">Популярне<");
    expect(html).toContain('aria-label="Чому ця річ тут: Новинка"');
  });
});

describe("collection card (п. 8)", () => {
  it("shows the title, the count and every product's photo", () => {
    const items = [
      card("a", { brandName: "A" }),
      card("b", { brandName: "B" }),
      card("c", { brandName: "C" }),
    ];
    const html = renderToString(
      <CollectionFace
        title="Образ на побачення"
        items={items}
        onOpen={() => {}}
      />,
    );
    expect(html).toContain("Образ на побачення");
    expect(html).toContain("3 речі, які вдягаються разом");
    for (const item of items) expect(html).toContain(item.photoUrl);
    expect(html).toContain(
      'aria-label="Переглянути добірку: Образ на побачення"',
    );
    // Each photo opens its own card.
    for (const item of items) {
      expect(html).toContain(
        `aria-label="Відкрити картку: ${item.name}, ${item.brandName}"`,
      );
    }
  });
});

describe("swipe memory and the queue", () => {
  it("a buyer's swipes from the server are added, never removed", () => {
    const state = feedReducer(emptyProgress, { type: "like", id: "a" });
    const merged = feedReducer(state, { type: "merge", viewedIds: ["a", "b"] });
    expect(merged.viewedIds).toEqual(["a", "b"]);
    expect(merged.favoriteIds).toEqual(["a"]);
    expect(feedReducer(merged, { type: "merge", viewedIds: ["b"] })).toBe(
      merged,
    );
  });

  it("is stored and read back; anything odd reads as empty", () => {
    const memory = recordSwipe(
      EMPTY_MEMORY,
      { brandName: "Mint", category: "dresses" },
      "skip",
    );
    expect(parseMemory(JSON.parse(JSON.stringify(memory)))).toEqual(memory);
    expect(parseMemory("nonsense")).toEqual(EMPTY_MEMORY);
    expect(parseMemory({ decisions: -1, skipMarks: [1, {}] })).toEqual(
      EMPTY_MEMORY,
    );
  });
});

describe("likes for «Популярне зараз» (п. 6)", () => {
  it("one like per product and day per tab, sent in the background", () => {
    const storage = memoryStorage();
    const send = vi.fn(() => Promise.resolve());
    const now = new Date("2026-12-11T10:00:00Z");
    expect(recordProductLike("p1", { storage, send, now })).toBe(true);
    expect(recordProductLike("p1", { storage, send, now })).toBe(false);
    expect(recordProductLike("p2", { storage, send, now })).toBe(true);
    expect(
      recordProductLike("p1", {
        storage,
        send,
        now: new Date("2026-12-12T10:00:00Z"),
      }),
    ).toBe(true);
    expect(send).toHaveBeenCalledTimes(3);
    expect(send).toHaveBeenCalledWith({ productId: "p1" });
  });

  it("a failed send is never an error for the buyer", async () => {
    const send = vi.fn(() => Promise.reject(new Error("offline")));
    expect(() =>
      recordProductLike("p1", { storage: null, send }),
    ).not.toThrow();
    await Promise.resolve();
  });
});
