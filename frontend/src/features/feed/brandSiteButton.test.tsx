import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import type { FeedCard } from "../../api/types";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FeedPage, feedQueryKey } from "./FeedPage";
import { currentCard, emptyProgress, feedReducer } from "./queue";
import { feedCommandForKey, openBrandSite } from "./keyboard";
import { SwipeCard } from "./SwipeCard";

vi.mock("../../shared/reveal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../shared/reveal")>()),
  useReveal: () => () => undefined,
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

const card: FeedCard = {
  id: "c1",
  name: "Лляна сукня",
  brandName: "Lileya",
  priceUah: 2400,
  photoUrl: "https://cdn.example.com/c1.jpg",
  productUrl: "https://lileya.ua/dress?color=red#top",
  brandStoreCities: [],
};

function swipe(c: FeedCard, onSwipe = vi.fn(() => true), onFlip = vi.fn()) {
  return renderToString(
    <SwipeCard
      card={c}
      exit={null}
      onSwipe={onSwipe}
      onExited={vi.fn()}
      flipped={false}
      onFlippedChange={onFlip}
    />,
  );
}

function renderFeed(cards: FeedCard[], url = "/feed") {
  const client = new QueryClient();
  client.setQueryData(feedQueryKey, { items: cards });
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <FeedPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** «Перейти на сайт бренду» links (the card's front and back each have one). */
const brandSiteLinks = (html: string) =>
  html.match(/<a[^>]*_brandSite[^>]*>[\s\S]*?<\/a>/g) ?? [];

/** The swipe card on top in a rendered feed (the inert one under it is aria-hidden). */
const topCardOf = (html: string) => html.slice(html.indexOf("_swipeCard"));

const LABEL =
  "Перейти на сайт бренду: Лляна сукня (відкриється в новій вкладці)";

describe("«Перейти на сайт бренду» is on the swipe card itself (same as every page)", () => {
  it("on the front and on the back, nowhere under the card", () => {
    const html = swipe(card);
    expect(brandSiteLinks(html)).toHaveLength(2);
    expect(html).toContain("Перейти на сайт бренду");
    expect(renderFeed([card])).not.toContain("_brandLine");
  });

  it("opens productUrl with UTM in a new tab, with the accessible name", () => {
    const [link = ""] = brandSiteLinks(swipe(card));
    expect(link).toContain(
      'href="https://lileya.ua/dress?color=red&amp;utm_source=fulla#top"',
    );
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener noreferrer"');
    expect(link).toContain(`aria-label="${LABEL}"`);
    expect(link).toContain('draggable="false"');
  });

  it("without a product URL: no link", () => {
    const html = swipe({ ...card, productUrl: "" });
    expect(brandSiteLinks(html)).toHaveLength(0);
    expect(html).not.toContain("Перейти на сайт бренду");
  });

  it("never starts a swipe: it keeps the feed keys and the pointer to itself", () => {
    for (const link of brandSiteLinks(swipe(card))) {
      expect(link).toContain("data-no-swipe");
    }
    const parts = readFileSync("src/shared/ProductCard/parts.tsx", "utf8");
    const component = parts.slice(
      parts.indexOf("export function BrandSiteLink"),
    );
    // Native pointer / touch starts stop at the link (motion listens natively on the card).
    expect(component).toContain("useNoDragStart(ref, href)");
    expect(component).toContain("onPointerDown={stop}");
  });

  it("follows the card on top: after a swipe, the next product's page", () => {
    const a: FeedCard = { ...card, id: "a", brandName: "Lileya" };
    const b: FeedCard = {
      ...card,
      id: "b",
      name: "Светр",
      brandName: "Gunia",
      productUrl: "https://gunia.ua/b",
    };
    // The deck order is drawn (brandAffinity.ts): whichever card is on top, the link is its.
    const before = topCardOf(renderFeed([a, b]));
    const [first, second] = brandSiteLinks(before)[0]?.includes("lileya.ua")
      ? [a, b]
      : [b, a];
    expect(brandSiteLinks(before)[0]).toContain(new URL(first.productUrl).host);

    const progress = feedReducer(emptyProgress, { type: "skip", id: first.id });
    const top = currentCard([first, second], progress);
    expect(top?.id).toBe(second.id);
    const [after = ""] = brandSiteLinks(swipe(top ?? first));
    expect(after).toContain(new URL(second.productUrl).host);
    expect(after).toContain("utm_source=fulla");
    expect(after).not.toContain(new URL(first.productUrl).host);
  });
});

describe("keyboard", () => {
  it("«O» (also Shift+O and «щ» on the Ukrainian layout) opens the brand's site", () => {
    expect(feedCommandForKey({ key: "o" })).toBe("open");
    expect(feedCommandForKey({ key: "O", shiftKey: true })).toBe("open");
    expect(feedCommandForKey({ key: "щ" })).toBe("open");
    expect(feedCommandForKey({ key: "o", ctrlKey: true })).toBeNull();
    expect(feedCommandForKey({ key: "o", targetTag: "INPUT" })).toBeNull();
  });

  it("the swipe keys do nothing while the focus is on «Перейти на сайт бренду»", () => {
    for (const key of ["ArrowRight", "ArrowLeft", " ", "o"]) {
      expect(
        feedCommandForKey({ key, targetTag: "A", targetNoSwipe: true }),
      ).toBeNull();
    }
    // elsewhere they still work
    expect(feedCommandForKey({ key: "ArrowRight" })).toBe("like");
    expect(feedCommandForKey({ key: "ArrowLeft" })).toBe("skip");
  });

  it("openBrandSite opens the current card's page with UTM in a new tab", () => {
    const open = vi.fn();
    expect(openBrandSite(card, open)).toBe(true);
    expect(open).toHaveBeenCalledWith(
      "https://lileya.ua/dress?color=red&utm_source=fulla#top",
    );
    expect(openBrandSite({ productUrl: "" }, open)).toBe(false);
    expect(openBrandSite(null, open)).toBe(false);
    expect(open).toHaveBeenCalledTimes(1);
  });
});
