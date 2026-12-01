import { afterEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import type { FeedCard } from "../../api/types";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrandLine } from "./BrandLine";
import { BrandSiteButton, BrandSiteLink } from "./BrandSiteButton";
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

type AnyProps = Record<string, unknown> & { children?: ReactNode };

const card: FeedCard = {
  id: "c1",
  name: "Лляна сукня",
  brandName: "Lileya",
  priceUah: 2400,
  photoUrl: "https://cdn.example.com/c1.jpg",
  productUrl: "https://lileya.ua/dress?color=red#top",
  brandStoreCities: [],
};

const LABEL =
  "Відкрити товар Лляна сукня на сайті бренду Lileya (нова вкладка)";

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

function line(c: Pick<FeedCard, "name" | "brandName" | "productUrl">) {
  return renderToString(
    <MemoryRouter>
      <BrandLine card={c} />
    </MemoryRouter>,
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

/** The brand line under the card in the rendered feed. */
const brandLineOf = (html: string) =>
  html.match(/<div class="[^"]*_brandLine[^"]*">[\s\S]*?<\/div>/)?.[0] ?? "";

describe("the swipe card's front has no «На сайт бренду»", () => {
  it("neither on the front nor anywhere on the card", () => {
    const html = swipe(card);
    expect(html).not.toContain("На сайт бренду");
    expect(html).not.toContain("data-no-swipe");
    expect(html).not.toContain("_priceRow");
  });
});

describe("the button under the swipe card", () => {
  it("has no «усі товари бренду на FULLA» link: only «На сайт бренду»", () => {
    const html = line(card);
    expect(html).not.toContain("усі товари бренду");
    expect(html).not.toContain("?brand=");
    expect(html).not.toContain("Скоро");
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(brandLineOf(renderFeed([card]))).not.toContain("усі товари бренду");
  });

  it("is as wide as the card: the only child of the brand row, which fills the card's cell", () => {
    const html = line(card);
    expect(html).toMatch(
      /^<div class="[^"]*_brandLine[^"]*"><a class="[^"]*_brandSiteButton[^"]*"/,
    );
    const css = readFileSync("src/features/feed/FeedPage.module.css", "utf8");
    const rule = (selector: string) =>
      css.match(new RegExp(`\\n${selector} \\{([^}]*)\\}`))?.[1] ?? "";
    const row = rule("\\.brandLine");
    expect(row).toContain("grid-area: brand;");
    expect(row).toContain("justify-self: stretch;");
    expect(row).toContain("width: 100%;");
    expect(row).toContain("min-height: var(--control-height);");
    const button = rule("\\.brandLine > \\.brandSiteButton");
    expect(button).toContain("flex: 1 1 auto;");
    expect(button).toContain("justify-content: center;");
    expect(button).toContain("min-height: var(--control-height);");
  });

  it("opens productUrl with UTM in a new tab, with the accessible name", () => {
    const html = line(card);
    const button =
      html.match(/<a[^>]*target="_blank"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? "";
    expect(button).toContain(
      'href="https://lileya.ua/dress?color=red&amp;utm_source=fulla#top"',
    );
    expect(button).toContain('rel="noopener noreferrer"');
    expect(button).toContain(`aria-label="${LABEL}"`);
    expect(button).toContain("На сайт бренду");
    expect(button).toContain('draggable="false"');
  });

  it("without a product URL: no button, but the row keeps its place", () => {
    const html = line({ ...card, productUrl: "" });
    expect(html).not.toContain("<a");
    expect(html).toMatch(
      /^<div class="[^"]*_brandLine[^"]*" aria-hidden="true"><\/div>$/,
    );
    expect(
      renderToString(<BrandSiteButton card={{ ...card, productUrl: "  " }} />),
    ).toBe("");
  });

  it("never starts a swipe: it keeps the feed keys and the pointer to itself", () => {
    expect(line(card).match(/data-no-swipe/g)).toHaveLength(1);
    const tree = BrandSiteLink({
      href: "https://x.ua",
      label: LABEL,
    }) as ReactElement<AnyProps>;
    expect(isValidElement(tree)).toBe(true);
    for (const handler of ["onClick", "onPointerDown"] as const) {
      const event = { stopPropagation: vi.fn() };
      (tree.props[handler] as (e: typeof event) => void)(event);
      expect(event.stopPropagation).toHaveBeenCalledTimes(1);
    }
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
    // The deck order is drawn (brandAffinity.ts): whichever card is on top, the button is its.
    const before = brandLineOf(renderFeed([a, b]));
    const [first, second] = before.includes("lileya.ua") ? [a, b] : [b, a];
    expect(before).toContain(new URL(first.productUrl).host);
    expect(before).not.toContain(new URL(second.productUrl).host);

    // A swipe marks the top card viewed; the button is drawn for the next card on top.
    const progress = feedReducer(emptyProgress, { type: "skip", id: first.id });
    const top = currentCard([first, second], progress);
    expect(top?.id).toBe(second.id);
    const after = line(top ?? first);
    expect(after).toContain(new URL(second.productUrl).host);
    expect(after).toContain("utm_source=fulla");
    expect(after).toContain(
      `${second.name} на сайті бренду ${second.brandName}`,
    );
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

  it("the swipe keys do nothing while the focus is on «На сайт бренду»", () => {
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
