import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import type { FeedCard, FeedPageResponse, FeedResponse } from "../api/types";

const getFeedPage =
  vi.fn<(cursor: string | null, limit: number) => Promise<FeedPageResponse>>();
vi.mock("../api/client", () => ({
  getFeedPage: (cursor: string | null, limit: number) =>
    getFeedPage(cursor, limit),
}));

const {
  FIRST_PAGE,
  NEXT_PAGE,
  feedQueryKey,
  isFeedLoading,
  loadFeed,
  mergeById,
} = await import("./feedQuery");

const card = (id: string, name = `Сукня ${id}`): FeedCard => ({
  id,
  name,
  brandName: "Бренд",
  priceUah: 1000,
  photoUrl: "https://example.com/a.jpg",
  productUrl: "https://brand.example/a",
});

/** Three pages: [a, b], [c, d], [e], with the cursors "p2" and "p3". */
function threePages() {
  getFeedPage.mockImplementation(async (cursor) => {
    if (cursor === null)
      return { items: [card("a"), card("b")], nextCursor: "p2", total: 5 };
    if (cursor === "p2")
      return { items: [card("c"), card("d")], nextCursor: "p3", total: 5 };
    return { items: [card("e")], nextCursor: null, total: 5 };
  });
}

describe("loadFeed: the feed page by page (api.md §2.2 «Feed pages»)", () => {
  beforeEach(() => getFeedPage.mockReset());

  it("an answer without nextCursor and total (an older server) is the whole feed: one request, complete", async () => {
    getFeedPage.mockResolvedValue({
      items: [card("a"), card("b")],
    } as unknown as FeedPageResponse);
    const client = new QueryClient();
    const result = await loadFeed(client);

    expect(getFeedPage).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      items: [card("a"), card("b")],
      total: 2,
      complete: true,
    });
    expect(isFeedLoading(result)).toBe(false);
  });

  it("a cursor that brings no new cards ends the reading (no endless requests)", async () => {
    getFeedPage.mockImplementation(async (cursor) =>
      cursor === null
        ? { items: [card("a")], nextCursor: "same", total: 1 }
        : { items: [card("a")], nextCursor: "same", total: 1 },
    );
    const result = await loadFeed(new QueryClient());

    expect(getFeedPage).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ total: 1, complete: true });
  });

  it("follows the cursors to the last page: a small first page, then big ones", async () => {
    threePages();
    const result = await loadFeed(new QueryClient());

    expect(result.items.map((c) => c.id)).toEqual(["a", "b", "c", "d", "e"]);
    expect(result).toMatchObject({ total: 5, complete: true });
    expect(getFeedPage.mock.calls).toEqual([
      [null, FIRST_PAGE],
      ["p2", NEXT_PAGE],
      ["p3", NEXT_PAGE],
    ]);
  });

  it("on the first read, puts every page into the cache as it arrives, so it renders at once", async () => {
    const client = new QueryClient();
    const seen: FeedResponse[] = [];
    client.getQueryCache().subscribe((event) => {
      const data = event.query.state.data as FeedResponse | undefined;
      if (event.type === "updated" && data !== undefined) seen.push(data);
    });
    threePages();

    await loadFeed(client);

    expect(seen.map((d) => [d.items.length, d.complete])).toEqual([
      [2, false],
      [4, false],
    ]);
    expect(isFeedLoading(seen[0])).toBe(true);
  });

  it("a refetch keeps the cards on screen and replaces them once, at the end", async () => {
    const client = new QueryClient();
    client.setQueryData(feedQueryKey, { items: [card("old")] });
    threePages();

    await loadFeed(client);

    expect(
      client.getQueryData<FeedResponse>(feedQueryKey)?.items.map((c) => c.id),
    ).toEqual(["old"]);
  });

  it("a card that comes twice (it moved between pages) is kept once, with its latest data", () => {
    expect(
      mergeById(
        [card("a"), card("b", "старе")],
        [card("b", "нове"), card("c")],
      ).map((c) => [c.id, c.name]),
    ).toEqual([
      ["a", "Сукня a"],
      ["b", "нове"],
      ["c", "Сукня c"],
    ]);
  });

  it("data without the paging fields (saved data, tests) counts as complete", () => {
    expect(isFeedLoading({ items: [] })).toBe(false);
    expect(isFeedLoading(undefined)).toBe(false);
    expect(isFeedLoading({ items: [], complete: false, total: 9 })).toBe(true);
  });
});
