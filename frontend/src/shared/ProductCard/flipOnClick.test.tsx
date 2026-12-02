import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import type { FeedCard } from "../../api/types";
import { CatalogTileView } from "../../features/catalog/CatalogTile";
import { SwipeCard } from "../../features/feed/SwipeCard";
import { ProductModalView } from "../SavedProducts/ProductModal";
import { createCardTap, NO_FLIP_SELECTOR } from "./cardTap";
import { flipCardProps } from "./ProductCard";

/**
 * The full card (the modal) and the swipe card flip on a click anywhere — photo, empty space,
 * name, price, the text on the back — but not on its controls: the sizes, ♥, «Перейти на сайт
 * бренду», links and «Перевернути» itself (it flips once, by its own handler).
 */

const card: FeedCard = {
  id: "p1",
  name: "Сукня льняна",
  brandName: "Lileya",
  priceUah: 2400,
  photoUrl: "https://img.example/p1.jpg",
  productUrl: "https://lileya.example/dress",
  sizes: [
    { label: "S", available: true },
    { label: "M", available: false },
  ],
  description: "Вільний крій",
};

/**
 * A stand-in for a DOM element in the card: `closest` walks it and its ancestors (inner first)
 * and matches tag names and [attribute] selectors, like the browser's Element.closest.
 */
function element(...path: string[]) {
  const matches = (node: string, selector: string) => {
    const [tag, ...attrs] = node.split(" ");
    return selector
      .split(", ")
      .some((part) =>
        part.startsWith("[") ? attrs.includes(part) : part === tag,
      );
  };
  return {
    closest: (selector: string) =>
      path.find((node) => matches(node, selector)) ?? null,
  };
}

/** Where things sit in the rendered card (inner first, the card itself last). */
const CARD = "div [data-flip-card]";
const PHOTO = element("img", "div", "div", CARD);
const EMPTY = element(CARD);
const NAME = element("h2", "div", CARD);
const PRICE = element("p", "div", CARD);
const BACK_TEXT = element("p", "section", "div", CARD);
const SIZE = element("li", "ul", "div", "div [data-no-flip]", "div", CARD);
const HEART = element("svg", "button", "div", CARD);
const BRAND_SITE = element("span", "a", "div", "div", CARD);
const FLIP_BUTTON = element("button", "div", "div", CARD);

function setup({ selection = false } = {}) {
  const flip = vi.fn();
  const props = flipCardProps(
    createCardTap({ hasSelection: () => selection }),
    flip,
  );
  /** Press and release on `target`, moved by `dx` px. */
  function click(target: unknown, dx = 0) {
    props.onPointerDown({
      clientX: 100,
      clientY: 100,
      timeStamp: 1000,
      target: null,
    });
    props.onClick({
      clientX: 100 + dx,
      clientY: 100,
      timeStamp: 1080,
      target: target as EventTarget,
    });
  }
  return { flip, props, click };
}

describe("a click anywhere on the card flips it", () => {
  it("a click on the photo flips it; again on the back flips it back", () => {
    const { flip, click } = setup();
    click(PHOTO);
    expect(flip).toHaveBeenCalledTimes(1);
    click(BACK_TEXT);
    expect(flip).toHaveBeenCalledTimes(2);
  });

  it("so does a click on the empty space, the name or the price", () => {
    for (const target of [EMPTY, NAME, PRICE]) {
      const { flip, click } = setup();
      click(target);
      expect(flip).toHaveBeenCalledOnce();
    }
  });

  it("a click on a size, ♥, «Перейти на сайт бренду» or «Перевернути» does not", () => {
    const { flip, click } = setup();
    for (const target of [SIZE, HEART, BRAND_SITE, FLIP_BUTTON]) click(target);
    expect(flip).not.toHaveBeenCalled();
    // The selector of the spec, and nothing that would match the card itself (role="button").
    for (const part of ["button", "a", "input", "[data-no-flip]"]) {
      expect(NO_FLIP_SELECTOR.split(", ")).toContain(part);
    }
    expect(NO_FLIP_SELECTOR).not.toContain("role");
  });

  it("a swipe or a drag (more than 8 px) does not flip", () => {
    const { flip, click } = setup();
    click(PHOTO, 9);
    click(PHOTO, -60);
    expect(flip).not.toHaveBeenCalled();
    click(PHOTO, 7);
    expect(flip).toHaveBeenCalledOnce();
  });

  it("a click that ends a text selection does not flip", () => {
    const { flip, click } = setup({ selection: true });
    click(BACK_TEXT);
    expect(flip).not.toHaveBeenCalled();
  });
});

describe("the keyboard: the card is a button «Перевернути картку»", () => {
  const key = (name: string, onCard = true) => {
    const target = {};
    return {
      key: name,
      target: target as EventTarget,
      currentTarget: (onCard ? target : {}) as EventTarget,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    };
  };

  it("Enter flips it (and Space too), without scrolling or reaching the feed's keys", () => {
    for (const name of ["Enter", " "]) {
      const { flip, props } = setup();
      const event = key(name);
      props.onKeyDown(event);
      expect(flip).toHaveBeenCalledOnce();
      expect(event.preventDefault).toHaveBeenCalledOnce();
      expect(event.stopPropagation).toHaveBeenCalledOnce();
    }
  });

  it("other keys, or Enter on a control inside (the link), do not", () => {
    const { flip, props } = setup();
    props.onKeyDown(key("a"));
    props.onKeyDown(key("Enter", false));
    expect(flip).not.toHaveBeenCalled();
  });
});

describe("where it is", () => {
  const BUTTON =
    /<div[^>]*_inner_[^>]*role="button"[^>]*tabindex="0"[^>]*aria-label="Перевернути картку"[^>]*title="Натисни, щоб перевернути"/;

  it("the full card in the modal", () => {
    const html = renderToString(
      <ProductModalView
        product={card}
        onClose={() => {}}
        titleId="t"
        reduceMotion
      />,
    );
    expect(html).toMatch(BUTTON);
    // «Перевернути» stays.
    expect(html).toContain("Перевернути</button>");
  });

  it("the swipe card", () => {
    const html = renderToString(
      <SwipeCard
        card={card}
        exit={null}
        onSwipe={() => true}
        onExited={() => {}}
        flipped={false}
        onFlippedChange={() => {}}
      />,
    );
    expect(html).toMatch(BUTTON);
  });

  it("not the catalogue tile: a click there opens the full card", () => {
    const html = renderToString(
      <MemoryRouter>
        <CatalogTileView
          card={card}
          isFavorite={false}
          onOpen={() => {}}
          onLike={() => {}}
        />
      </MemoryRouter>,
    );
    expect(html).not.toContain("data-flip-card");
    expect(html).not.toMatch(/_inner_[^>]*role="button"/);
  });

  it("the sizes are a no-flip zone, ♥ is a button, «Перейти на сайт бренду» a link", () => {
    const html = renderToString(
      <ProductModalView
        product={card}
        onClose={() => {}}
        heart={{
          pressed: false,
          label: "Додати у Вподобане",
          onToggle: () => {},
        }}
        titleId="t"
        reduceMotion
      />,
    );
    expect(html).toMatch(/<div[^>]*_row_[^>]*data-no-flip=""/);
    expect(html).toMatch(/<button[^>]*_heart_/);
    expect(html).toMatch(/<a[^>]*_brandSite_[^>]*>Перейти на сайт бренду/);
  });

  it("a pointer cursor over the card", () => {
    const css = readFileSync(
      "src/shared/ProductCard/ProductCard.module.css",
      "utf8",
    );
    expect(css).toMatch(/\.inner\[role="button"\]\s*{\s*cursor: pointer;/);
  });
});
