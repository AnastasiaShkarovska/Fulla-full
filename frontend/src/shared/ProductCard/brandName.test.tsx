import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import type { FeedCard } from "../../api/types";
import { SwipeCard } from "../../features/feed/SwipeCard";
import { recordBrandClick } from "../brandClicks";
import { brandSiteHref } from "../links";
import { ProductModalView } from "../SavedProducts/ProductModal";
import { createCardTap } from "./cardTap";
import { BrandName } from "./parts";
import { ProductCard } from "./ProductCard";

/**
 * The brand name on the card («CHER'17» under the colours) opens the brand's site (the home
 * page from the product URL) in a new tab: on both sides of the card and in the product
 * window, the same everywhere. A click never flips the card and never opens the product.
 */

// BrandName is called as a plain function below: its hooks are not under test.
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useRef: (value: unknown) =>
      globalThis.__plainCall ? { current: value } : actual.useRef(value),
    useEffect: (...args: Parameters<typeof actual.useEffect>) =>
      globalThis.__plainCall ? undefined : actual.useEffect(...args),
  };
});

vi.mock("../brandClicks", () => ({ recordBrandClick: vi.fn() }));

declare global {
  var __plainCall: boolean | undefined;
}

const card: FeedCard = {
  id: "p1",
  name: "Сукня льняна",
  brandName: "CHER'17",
  priceUah: 2400,
  photoUrl: "https://img.example/p1.jpg",
  productUrl: "https://cher17.com/products/dress?color=red#top",
  description: "Вільний крій",
};

const SITE = "https://cher17.com/?utm_source=fulla";
const LABEL = "Відкрити сайт бренду CHER&#x27;17 у новій вкладці";

/** Every link with the brand-site label in the markup. */
const brandLinks = (html: string) =>
  html.match(/<a [^>]*aria-label="Відкрити сайт бренду[^>]*>[^<]*<\/a>/g) ?? [];

function expectBrandLink(link: string | undefined) {
  expect(link).toContain(`href="${SITE}"`);
  expect(link).toContain('target="_blank"');
  expect(link).toContain('rel="noopener noreferrer"');
  expect(link).toContain(`aria-label="${LABEL}"`);
  expect(link).toContain(">CHER&#x27;17</a>");
}

describe("brandSiteHref", () => {
  it("is the home page of the product's site, with utm_source=fulla", () => {
    expect(brandSiteHref(card.productUrl)).toBe(SITE);
    expect(brandSiteHref("http://shop.example:8080/a/b")).toBe(
      "http://shop.example:8080/?utm_source=fulla",
    );
  });

  it("is null without a valid http(s) product URL", () => {
    for (const url of [undefined, null, "", "javascript:alert(1)", "cher17"])
      expect(brandSiteHref(url)).toBeNull();
  });
});

describe("the brand name links to the brand's site", () => {
  it("on both sides of the card", () => {
    const html = renderToString(<ProductCard card={card} flipOnClick />);
    const links = brandLinks(html);
    expect(links).toHaveLength(2);
    for (const link of links) expectBrandLink(link);
    // Not the brand's page in FULLA.
    expect(html).not.toContain('href="/?brand=');
  });

  it("in the product window and on the swipe card", () => {
    const modal = renderToString(
      <ProductModalView
        product={card}
        onClose={() => {}}
        titleId="t"
        reduceMotion
      />,
    );
    const swipe = renderToString(
      <SwipeCard
        card={card}
        exit={null}
        onSwipe={() => true}
        onExited={() => {}}
        flipped={false}
        onFlippedChange={() => {}}
      />,
    );
    for (const html of [modal, swipe]) {
      expect(brandLinks(html)).toHaveLength(2);
      expectBrandLink(brandLinks(html)[0]);
    }
  });

  it("stays plain text without a product URL", () => {
    const html = renderToString(
      <ProductCard card={{ ...card, productUrl: "" }} />,
    );
    expect(brandLinks(html)).toHaveLength(0);
    expect(html).toMatch(/<p class="_brand_\w+" title="CHER&#x27;17">/);
  });

  it("a click opens the site in a new tab and does not flip the card", () => {
    globalThis.__plainCall = true;
    let link: ReactElement<Record<string, unknown>>;
    try {
      link = BrandName({ card }) as ReactElement<Record<string, unknown>>;
    } finally {
      globalThis.__plainCall = false;
    }
    expect(link.type).toBe("a");
    expect(link.props).toMatchObject({
      href: SITE,
      target: "_blank",
      rel: "noopener noreferrer",
    });

    // The click stops at the link: the card's flip and «Відкрити картку» never see it…
    const event = { stopPropagation: vi.fn() };
    (link.props.onClick as (e: typeof event) => void)(event);
    expect(event.stopPropagation).toHaveBeenCalledOnce();
    expect(recordBrandClick).toHaveBeenCalledWith("CHER'17");
    // …the press does not start a swipe…
    const press = { stopPropagation: vi.fn() };
    (link.props.onPointerDown as (e: typeof press) => void)(press);
    expect(press.stopPropagation).toHaveBeenCalledOnce();
    expect(link.props["data-no-swipe"]).toBe("");

    // …and even a tap that reached the card would not flip it (the target is a link).
    const tap = createCardTap();
    const onFlip = vi.fn();
    tap.pointerDown({ clientX: 10, clientY: 10, timeStamp: 0 });
    const flipped = tap.click(
      {
        clientX: 10,
        clientY: 10,
        timeStamp: 50,
        target: {
          closest: (selector: string) =>
            selector.split(", ").includes("a") ? {} : null,
        },
      },
      { active: true, onFlip },
    );
    expect(flipped).toBe(false);
    expect(onFlip).not.toHaveBeenCalled();
  });

  it("looks like the name; underline on hover; focus ring only for the keyboard", () => {
    const css = readFileSync(
      new URL("./ProductCard.module.css", import.meta.url),
      "utf8",
    );
    expect(css).toMatch(/\.brandLink \{[^}]*cursor: pointer;/);
    expect(css).toMatch(/\.brandLink \{[^}]*text-decoration: none;/);
    expect(css).toMatch(
      /\.brandLink:hover,\s*\.brandLink:focus-visible \{[^}]*text-decoration: underline;/,
    );
    expect(css).toMatch(
      /\.brandLink:focus:not\(:focus-visible\) \{\s*outline: none;/,
    );
  });
});
