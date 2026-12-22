import { isValidElement, type ReactElement, type ReactNode } from "react";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { FeedCard } from "../../api/types";
import { CatalogTileView } from "../../features/catalog/CatalogTile";
import { SwipeCard } from "../../features/feed/SwipeCard";
import { ProductModalView } from "../SavedProducts/ProductModal";
import { createCardTap } from "./cardTap";
import { FlipButton, FlipButtonView } from "./FlipButton";
import { ProductCardView } from "./ProductCard";
import { ProductCardBack } from "./ProductCardBack";
import { ProductCardFront } from "./ProductCardFront";

/**
 * «↻ ПЕРЕВЕРНУТИ» on the open card (the swipe feed and the product modal): across the info
 * column, at its bottom; «↻ НАЗАД» in the same place on the back. Pressing it flips the card
 * and never swipes. Tiles never have it (the catalogue, the brand page, «Вподобане»), and the
 * open card has no ♥.
 */

const card: FeedCard = {
  id: "p1",
  name: "Сукня льняна",
  brandName: "Lileya",
  priceUah: 2400,
  photoUrl: "https://img.example/p1.jpg",
  productUrl: "https://lileya.example/dress",
  description: "Вільний крій",
};

type AnyProps = Record<string, unknown> & { children?: ReactNode };

/** Every element of a tree, depth first. */
function elements(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<AnyProps>(node)) return [];
  return [node, ...elements(node.props.children)];
}

const ofType = (tree: ReactNode, type: unknown) =>
  elements(tree).filter((element) => element.type === type);

/** A click / pointer event as React gives it; only stopPropagation is read. */
const event = () => ({ stopPropagation: vi.fn() });

const FLIP_BUTTON = /<button[^>]*data-flip-button/;

function swipeCard(flipped = false) {
  return renderToString(
    <SwipeCard
      card={card}
      exit={null}
      onSwipe={() => true}
      onExited={() => {}}
      flipped={flipped}
      onFlippedChange={() => {}}
    />,
  );
}

describe("the open card has it: the swipe feed and the product modal", () => {
  it("«ПЕРЕВЕРНУТИ» last in the info column, «‹ Назад» last in the back's bottom row; no ♥", () => {
    const html = swipeCard();
    expect(html).toMatch(
      /_info_[^"]*">[\s\S]*<button[^>]*_flip_[^>]*data-side="front"[^>]*aria-label="Перевернути картку"><svg[\s\S]*?<\/svg>Перевернути<\/button><\/div>/,
    );
    expect(html).toMatch(
      /_back_[^"]*" data-flip-button=""[\s\S]*_backBar_[^"]*"><div class="[^"]*_backMain_[^"]*">[\s\S]*?<\/div><button[^>]*_flip_[^>]*data-side="back"[^>]*aria-label="Перевернути картку назад до фото"><svg[\s\S]*?<\/svg><span[^>]*_backText_[^>]*>Назад<\/span><\/button><\/div>/,
    );
    expect(html).not.toMatch(/_heart_/);
    expect(html).not.toContain("Натисни, щоб перевернути");
  });

  it("not on a catalogue tile (catalogue, brand page, «Категорії», search)", () => {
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
    expect(html).not.toMatch(FLIP_BUTTON);
    expect(html).not.toContain("Перевернути</button>");
    // The catalogue keeps its ♥.
    expect(html).toMatch(/_heart_/);
  });

  // «Вподобане» tiles: SavedProducts.test.tsx (the catalogue's tile, no «Перевернути»).
  it("on the full card over the catalogue, brands, categories, search and «Вподобане»", () => {
    const html = renderToString(
      <ProductModalView
        product={card}
        onClose={() => {}}
        titleId="t"
        reduceMotion
      />,
    );
    expect(html).toMatch(FLIP_BUTTON);
    expect(html).toContain("Перевернути</button>");
    expect(html).toContain("Назад</span></button>");
    expect(html).not.toMatch(/_heart_/);
  });

  it("one component: the front and the back of the feed's card use FlipButton", () => {
    const front = ProductCardFront({ card, layout: "full", onFlip: () => {} });
    expect(ofType(front, FlipButton)).toHaveLength(1);
    expect(
      ofType(ProductCardFront({ card, layout: "full" }), FlipButton),
    ).toHaveLength(0);
    const back = ProductCardBack({
      card,
      layout: "full",
      onFlipBack: () => {},
    });
    expect(ofType(back, FlipButton)).toHaveLength(1);
    expect(
      ofType(ProductCardBack({ card, layout: "full" }), FlipButton),
    ).toHaveLength(0);
  });

  it("the look: a white pill with a 1.5px dark frame, 52px, dark with white text on hover", () => {
    const css = readFileSync(
      "src/shared/ProductCard/FlipButton.module.css",
      "utf8",
    );
    const tokens = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokens).toContain("--color-flip-button: #2e2e2b;");
    const base = /\.flip \{([^}]*)\}/.exec(css)?.[1] ?? "";
    for (const rule of [
      "width: 100%;",
      "height: 52px;",
      "margin-top: auto;",
      "border: 1.5px solid var(--color-flip-button);",
      "border-radius: 999px;",
      "background: var(--color-white);",
      "color: var(--color-flip-button);",
      "font-size: 15px;",
      "letter-spacing: 0.06em;",
      "text-transform: uppercase;",
      "background-color 0.2s ease",
    ]) {
      expect(base).toContain(rule);
    }
    expect(css).toMatch(
      /\.flip:hover:not\(:disabled\) \{[^}]*background: var\(--color-flip-button\);[^}]*color: var\(--color-white\);/,
    );
    // «‹ Назад» on the back: a secondary button — no fill, a thin dark frame, the site's button
    // height; only ‹ on a narrow card (a phone), ‹ + «Назад» (a third of the row) on a wide one.
    expect(css).toMatch(
      /\.flip\[data-side="back"\] \{[^}]*width: var\(--control-height\);[^}]*height: var\(--control-height\);[^}]*margin: 0;[^}]*border-width: var\(--border-width\);[^}]*border-color: var\(--color-text\);[^}]*background: transparent;/,
    );
    expect(css).toMatch(/\.backText \{[^}]*display: none;/);
    expect(css).toMatch(
      /@container \(min-width: 520px\) \{\s*\.flip\[data-side="back"\] \{[^}]*flex: 1 1 0;[^}]*width: auto;/,
    );
    expect(css).not.toMatch(/position: absolute/);
  });
});

describe("pressing it", () => {
  /** The feed's card (flipOnClick + flipButton), with a spy for the flip. */
  function feedCard(flipped = false) {
    const setFlipped = vi.fn<(value: boolean) => void>();
    const tree = ProductCardView({
      card,
      flipped,
      setFlipped,
      tap: createCardTap(),
      flipOnClick: true,
    });
    return { tree, setFlipped };
  }

  /** The <button> FlipButton renders on one side of `tree`. */
  function flipButtonOf(tree: ReactNode, side: "front" | "back") {
    const sideElement =
      side === "front"
        ? ofType(tree, ProductCardFront)[0]!
        : ofType(tree, ProductCardBack)[0]!;
    const render = sideElement.type as (props: AnyProps) => ReactNode;
    const flip = ofType(render(sideElement.props), FlipButton)[0]!;
    return FlipButtonView(
      flip.props as unknown as Parameters<typeof FlipButtonView>[0],
    ) as ReactElement<AnyProps>;
  }

  it("flips the feed's card to the back, and «НАЗАД» back to the photo", () => {
    const front = feedCard(false);
    (flipButtonOf(front.tree, "front").props.onClick as (e: unknown) => void)(
      event(),
    );
    expect(front.setFlipped).toHaveBeenCalledExactlyOnceWith(true);

    const back = feedCard(true);
    (flipButtonOf(back.tree, "back").props.onClick as (e: unknown) => void)(
      event(),
    );
    expect(back.setFlipped).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("its press and click stay inside the button: no swipe, no second flip by the card", () => {
    const button = flipButtonOf(feedCard().tree, "front");
    const press = event();
    const click = event();
    (button.props.onPointerDown as (e: unknown) => void)(press);
    (button.props.onClick as (e: unknown) => void)(click);
    expect(press.stopPropagation).toHaveBeenCalledOnce();
    expect(click.stopPropagation).toHaveBeenCalledOnce();
    // The feed's keys (→ like, ← skip) leave it alone; Enter and Space press it natively.
    expect(button.type).toBe("button");
    expect(button.props["data-no-swipe"]).toBe("");
    expect(button.props.draggable).toBe(false);
    expect(button.props["aria-label"]).toBe("Перевернути картку");
  });

  it("a tile has none on either side", () => {
    const tree = ProductCardView({
      card,
      layout: "tile",
      flipped: false,
      setFlipped: () => {},
      tap: createCardTap(),
    });
    const front = ofType(tree, ProductCardFront)[0]!;
    const back = ofType(tree, ProductCardBack)[0]!;
    expect(front.props.onFlip).toBeUndefined();
    expect(back.props.onFlipBack).toBeUndefined();
  });
});
