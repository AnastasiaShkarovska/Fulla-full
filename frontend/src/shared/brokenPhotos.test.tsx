import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FeedCard } from "../api/types";
import { CatalogPage } from "../features/catalog/CatalogPage";
import { FeedPage, feedQueryKey } from "../features/feed/FeedPage";
import {
  reportBrokenPhoto,
  resetBrokenPhotos,
  withoutBrokenPhotos,
} from "./brokenPhotos";

// A card whose photo did not load (404, not an image) is never shown in the catalogue or the
// swipe feed: no «FULLA / Фото недоступне» there; the deck goes on with the next card.

vi.mock("./reveal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./reveal")>()),
  useReveal: () => () => undefined,
}));

beforeEach(() => {
  resetBrokenPhotos();
  vi.spyOn(Math, "random").mockReturnValue(0.5);
});

afterEach(() => {
  resetBrokenPhotos();
  vi.restoreAllMocks();
});

const card = (
  id: string,
  name: string,
  brandName = "Mamakazala",
): FeedCard => ({
  id,
  name,
  brandName,
  priceUah: 410,
  photoUrl: `https://mamakazala.com.ua/${id}.jpg`,
  productUrl: `https://mamakazala.com.ua/product/${id}`,
});

const FEED = [
  card("ok-1", "Футболка Рубiкон чорна"),
  card("broken-1", "Футболка Рocket олива"),
  card("ok-2", "Плащ пончо олива"),
  card("broken-2", "Штани softshell"),
];

function render(url: string, page: "feed" | "catalog") {
  const client = new QueryClient();
  client.setQueryData(feedQueryKey, { items: FEED, complete: true });
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        {page === "feed" ? <FeedPage /> : <CatalogPage />}
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const names = (html: string) =>
  FEED.filter((c) => html.includes(c.name)).map((c) => c.id);

describe("cards whose photo does not load", () => {
  it("withoutBrokenPhotos leaves them out; the same array when none is broken", () => {
    expect(withoutBrokenPhotos(FEED, new Set())).toBe(FEED);
    expect(
      withoutBrokenPhotos(FEED, new Set(["broken-1"])).map((c) => c.id),
    ).toEqual(["ok-1", "ok-2", "broken-2"]);
  });

  it("?brand=mamakazala: the broken cards are gone, no «Фото недоступне», the count follows", () => {
    expect(names(render("/?brand=mamakazala", "catalog")).sort()).toEqual(
      ["broken-1", "broken-2", "ok-1", "ok-2"].sort(),
    );
    reportBrokenPhoto("broken-1");
    reportBrokenPhoto("broken-2");
    for (const url of ["/?brand=mamakazala", "/"]) {
      const html = render(url, "catalog");
      expect(names(html).sort()).toEqual(["ok-1", "ok-2"]);
      expect(html).not.toContain("Фото недоступне");
    }
    expect(render("/?brand=mamakazala", "catalog")).toContain("2 товари");
  });

  it("the swipe feed skips them: the next card is on top at once", () => {
    reportBrokenPhoto("broken-1");
    reportBrokenPhoto("broken-2");
    const html = render("/feed", "feed");
    expect(names(html).sort()).toEqual(["ok-1", "ok-2"]);
    expect(html).not.toContain("Фото недоступне");
  });

  it("the catalogue tile and the swipe cards report a photo that fails; other pages keep the placeholder", () => {
    const source = (path: string) =>
      readFileSync(new URL(path, import.meta.url), "utf8");
    expect(source("../features/catalog/CatalogTile.tsx")).toContain(
      "onPhotoError={() => reportBrokenPhoto(card.id)}",
    );
    const feed = source("../features/feed/FeedPage.tsx");
    expect(feed).toContain("onPhotoError={() => reportBrokenPhoto(top.id)}");
    expect(feed).toContain("onPhotoError={() => reportBrokenPhoto(under.id)}");
    // The card calls it once its <img> fails (or there is no URL at all).
    const parts = source("./ProductCard/parts.tsx");
    expect(parts).toMatch(/if \(failed\) onError\?\.\(\);/);
    expect(parts).toContain("onError={() => setFailed(true)}");
  });
});
