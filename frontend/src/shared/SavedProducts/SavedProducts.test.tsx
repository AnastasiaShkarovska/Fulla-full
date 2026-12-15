import { describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { favoritesLimitTexts, favoritesTexts } from "../messages";
import { lockPageScroll } from "../modalControl";
import type { SavedProduct } from "../productLists";
import type { CardCornerAction } from "../ProductCard/ProductCard";
import { ProductTile } from "../ProductCard/ProductTile";
import { CornerActionButtonView } from "../ProductCard/parts";
import { ProductModal, ProductModalView } from "./ProductModal";
import {
  SavedProductsTitle,
  SavedProductsView,
  type FocusTarget,
} from "./SavedProducts";
import {
  initialSavedProductsState,
  savedProductsReducer,
  type SavedProductsAction,
  type SavedProductsState,
} from "./savedProductsState";

type AnyProps = Record<string, unknown> & { children?: ReactNode };

/** All elements of a tree, depth first, through the children of every element. */
function elements(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<AnyProps>(node)) return [];
  // The title is its own (hook-free) component: look into what it draws.
  if (node.type === SavedProductsTitle) {
    const render = SavedProductsTitle as unknown as (
      props: AnyProps,
    ) => ReactNode;
    return [node, ...elements(render(node.props))];
  }
  return [node, ...elements(node.props.children)];
}

const dress: SavedProduct = {
  id: "a",
  name: "Сукня льняна",
  brandName: "Бренд А",
  priceUah: 2400,
  photoUrl: "https://example.com/a.jpg",
  productUrl: "https://brand-a.example/dress",
};
const shirt: SavedProduct = {
  id: "b",
  name: "Сорочка",
  brandName: "Бренд Б",
  priceUah: 1500,
  photoUrl: "https://example.com/b.jpg",
  productUrl: "https://brand-b.example/shirt",
};

const REMOVE = "Прибрати з вподобаного";
const BRAND_LINK = "Перейти на сайт бренду";
const LIMIT = 50;

/**
 * The list page with a real reducer behind `dispatch`: each call to `render()` draws the
 * current state, like React would after the update.
 */
function page(initialItems: SavedProduct[] = [dress, shirt]) {
  let items = initialItems;
  let state: SavedProductsState = initialSavedProductsState;
  const dispatch = (action: SavedProductsAction) => {
    state = savedProductsReducer(state, action);
  };
  const onRemove = vi.fn((id: string) => {
    items = items.filter((item) => item.id !== id);
  });
  const requestFocus = vi.fn<(target: FocusTarget) => void>();

  const props = () => ({
    titleId: "favorites-title",
    title: "Вподобане",
    items,
    emptyText: "Порожньо",
    emptyLinks: [{ to: "/feed", text: "Почати свайпати" }],
    listLabel: "Вподобані товари",
    removeLabel: favoritesTexts.removeLabel,
    onRemove,
    limit: LIMIT,
    state,
    dispatch,
    reduceMotion: true,
    requestFocus,
  });

  const render = () => {
    const all = elements(SavedProductsView(props()));
    const modal = all.find((element) => element.type === ProductModal);
    if (!modal) throw new Error("no ProductModal");
    const tiles = all.filter((element) => element.type === ProductTile);
    /** The shared tile of a product (the same ProductTile as in the catalogue). */
    const cardOf = (id: string) =>
      tiles.find((element) => (element.props.card as SavedProduct).id === id);
    const hearts = tiles.map((element) => element.props.heart);
    const crosses = tiles.map(
      (element) => element.props.cornerAction as CardCornerAction,
    );
    /** «✕» of a product's tile: it removes the product. */
    const removeOf = (id: string) =>
      cardOf(id)?.props.cornerAction as CardCornerAction | undefined;
    const counter = all.find(
      (element) =>
        element.props["aria-label"] ===
        favoritesLimitTexts.counterLabel(items.length, LIMIT),
    );
    return { all, modal, cardOf, hearts, crosses, removeOf, counter };
  };

  const html = () => renderToString(SavedProductsView(props()));

  /** Clicks a tile (opens the full card). */
  const open = (id: string) => {
    const tile = render().cardOf(id);
    if (!tile) throw new Error("no tile");
    (tile.props.onOpen as () => void)();
  };
  /** Presses «✕» of a tile (removes the product). */
  const unlike = (id: string) => {
    const cross = render().removeOf(id);
    if (!cross) throw new Error("no ✕");
    cross.onClick();
  };

  return { render, html, open, unlike, onRemove, requestFocus };
}

describe("«Вподобане»: the catalogue's tile", () => {
  it("the shared ProductTile: photo, name, brand, price, «✕» — no «Перевернути» on the front", () => {
    const markup = page().html();
    expect(markup).toMatch(
      /<img[^>]*src="https:\/\/example.com\/a.jpg"[^>]*alt="Сукня льняна"/,
    );
    expect(markup).toContain(">Сукня льняна</h2>");
    expect(markup).toContain(">Бренд А</a>");
    expect(markup).toContain(">2400 грн</p>");
    expect(markup).toMatch(
      /<div class="_tile_\w+"><article[^>]*data-layout="tile"/,
    );
    expect(markup).not.toContain("data-flip-button");
    expect(page().render().cardOf("a")?.type).toBe(ProductTile);
  });

  it("each tile has «✕» «Прибрати з вподобаного «назва»» and no ♥", () => {
    const view = page().render();
    expect(view.hearts).toEqual([undefined, undefined]);
    expect(view.crosses.map((cross) => cross.label)).toEqual([
      `${REMOVE} «Сукня льняна»`,
      `${REMOVE} «Сорочка»`,
    ]);
    expect(favoritesTexts.removeLabel).toBe(REMOVE);
  });

  it("«✕» is a plain button in the photo's corner: a thin cross, no ♥ anywhere on the page", () => {
    const markup = page().html();
    expect(markup).toMatch(
      /<button type="button" class="_heart_\w+" data-placement="photo" data-corner-action=""[^>]*aria-label="Прибрати з вподобаного «Сукня льняна»"[^>]*title="Прибрати з вподобаного «Сукня льняна»"[^>]*><svg[^>]*><path d="M6 6l12 12M18 6 6 18"/,
    );
    expect(markup).not.toContain("aria-pressed");
    // HeartIcon's path.
    expect(markup).not.toContain("M12 20.5s");
  });

  it("a click on «✕» stops there: it never reaches the tile (no card opens)", () => {
    const onClick = vi.fn();
    const button = CornerActionButtonView({
      action: { label: `${REMOVE} «Сукня льняна»`, onClick },
    });
    const event = { stopPropagation: vi.fn() };
    (button.props.onClick as (e: typeof event) => void)(event);
    expect(event.stopPropagation).toHaveBeenCalledOnce();
    expect(onClick).toHaveBeenCalledOnce();
    expect(button.props.type).toBe("button");
    expect(button.props["aria-label"]).toBe(`${REMOVE} «Сукня льняна»`);
  });
});

describe("«Вподобане»: «✕» removes the product", () => {
  it("removes it at once, without asking, updates the counter and never opens the card", () => {
    const { render, unlike, onRemove } = page();
    expect(render().counter?.props.children).toBe(
      favoritesLimitTexts.counter(2, LIMIT),
    );

    unlike("a");
    expect(onRemove).toHaveBeenCalledExactlyOnceWith("a");

    const after = render();
    expect(after.cardOf("a")).toBeUndefined();
    expect(after.cardOf("b")).toBeDefined();
    expect(after.crosses).toHaveLength(1);
    expect(after.counter?.props.children).toBe(
      favoritesLimitTexts.counter(1, LIMIT),
    );
    expect(after.modal.props.product).toBeNull();
  });

  it("moves the focus to the next card, then the previous one, then the title", () => {
    const { unlike, requestFocus } = page();
    unlike("a");
    expect(requestFocus).toHaveBeenLastCalledWith({ kind: "card", id: "b" });

    const second = page();
    second.unlike("b");
    expect(second.requestFocus).toHaveBeenLastCalledWith({
      kind: "card",
      id: "a",
    });
    second.unlike("a");
    expect(second.requestFocus).toHaveBeenLastCalledWith({ kind: "title" });
    expect(second.render().counter?.props.children).toBe(
      favoritesLimitTexts.counter(0, LIMIT),
    );
  });
});

describe("«Вподобане»: the full card over the page", () => {
  it("the swipe feed's open card: «Перевернути», no ♥", () => {
    const { render, open } = page();
    open("a");
    expect(render().modal.props.product).toEqual(dress);
    const html = renderToString(
      <ProductModal product={dress} onClose={() => {}} />,
    );
    expect(html).not.toMatch(/_heart_/);
    expect(html).toContain("data-flip-button");
  });

  it("the modal is a labelled dialog with the flipping card and «Перейти на сайт бренду» on it", () => {
    const html = renderToString(
      <ProductModal product={dress} onClose={() => {}} />,
    );
    expect(html).toMatch(/<dialog[^>]*role="dialog"/);
    expect(html).toContain('aria-modal="true"');
    const labelledBy = html.match(/aria-labelledby="([^"]+)"/)?.[1];
    expect(labelledBy).toBeDefined();
    expect(html).toMatch(
      new RegExp(`<h2 id="${labelledBy}"[^>]*>Сукня льняна</h2>`),
    );
    expect(html).toContain("Перевернути");
    expect(html).toContain("Деталі товару");
    expect(html).toMatch(
      new RegExp(
        `<a[^>]*href="https://brand-a.example/dress\\?utm_source=fulla"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>${BRAND_LINK}<`,
      ),
    );
    expect(html).toContain('aria-label="Закрити картку"');
  });

  it("closes by its «×», by Esc and by a click on the dimmed page", () => {
    const onClose = vi.fn();
    const all = elements(
      ProductModalView({
        product: dress,
        onClose,
        titleId: "t",
        reduceMotion: true,
      }),
    );
    const dialog = all[0];
    if (!dialog || dialog.type !== "dialog") throw new Error("no <dialog>");

    const esc = { preventDefault: vi.fn() };
    (dialog.props.onCancel as (e: typeof esc) => void)(esc);
    expect(esc.preventDefault).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledTimes(1);

    const close = all.find(
      (element) => element.props["aria-label"] === "Закрити картку",
    );
    (close?.props.onClick as () => void)();
    expect(onClose).toHaveBeenCalledTimes(2);

    // The backdrop: the element with onClick that is neither a button nor the dialog.
    const backdrop = all.find(
      (element) =>
        element.type !== "button" &&
        element !== dialog &&
        typeof element.props.onClick === "function",
    );
    (backdrop?.props.onClick as () => void)();
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("the list closes the modal through the reducer", () => {
    const { render, open } = page();
    open("a");
    (render().modal.props.onClose as () => void)();
    expect(render().modal.props.product).toBeNull();
  });

  it("locks the page scroll while open and gives it back after", () => {
    const body = { style: { overflow: "auto" } };
    const unlock = lockPageScroll(body);
    expect(body.style.overflow).toBe("hidden");
    unlock();
    expect(body.style.overflow).toBe("auto");
  });
});

describe("savedProductsReducer", () => {
  it("opens one card and closes it", () => {
    const open = savedProductsReducer(initialSavedProductsState, {
      type: "open",
      id: "a",
    });
    expect(open).toEqual({ openId: "a" });
    expect(savedProductsReducer(open, { type: "close" })).toEqual(
      initialSavedProductsState,
    );
  });
});
