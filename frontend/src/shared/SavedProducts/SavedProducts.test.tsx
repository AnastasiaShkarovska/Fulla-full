import { describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { favoritesLimitTexts, favoritesTexts } from "../messages.uk";
import { lockPageScroll } from "../modalControl";
import type { SavedProduct } from "../productLists";
import { ProductModal, ProductModalView } from "./ProductModal";
import { SavedProductsView, type FocusTarget } from "./SavedProducts";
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
const LIMIT = 25;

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
    const cardOf = (id: string) =>
      all.find((element) => element.props["data-focus-key"] === `card:${id}`);
    const removeButtons = all.filter(
      (element) =>
        element.type === "button" && element.props["aria-label"] === REMOVE,
    );
    /** The «✕» inside the list item of a product (the item's React key is the product ID). */
    const removeOf = (id: string) =>
      elements(all.find((element) => element.key === id)?.props.children).find(
        (child) =>
          child.type === "button" && child.props["aria-label"] === REMOVE,
      );
    const counter = all.find(
      (element) =>
        element.props["aria-label"] ===
        favoritesLimitTexts.counterLabel(items.length, LIMIT),
    );
    return { all, modal, cardOf, removeButtons, removeOf, counter };
  };

  const html = () => renderToString(SavedProductsView(props()));

  const click = (element: ReactElement<AnyProps> | undefined) => {
    if (!element) throw new Error("nothing to click");
    const event = { stopPropagation: vi.fn() };
    (element.props.onClick as (e: typeof event) => void)(event);
    return event;
  };

  /** Clicks a card (opens the full card). */
  const open = (id: string) => click(render().cardOf(id));

  return { render, html, click, open, onRemove, requestFocus };
}

describe("«Вподобане»: the compact card", () => {
  it("shows the photo, the name, the brand and the price — no ♥, no «Перевернути»", () => {
    const markup = page().html();
    expect(markup).toMatch(
      /<img[^>]*src="https:\/\/example.com\/a.jpg"[^>]*alt="Сукня льняна"/,
    );
    expect(markup).toContain(">Сукня льняна</h2>");
    expect(markup).toContain(">Бренд А</p>");
    expect(markup).toContain(">2400 грн</p>");
    expect(markup).not.toContain("aria-pressed");
    expect(markup).not.toContain("Перевернути");
    expect(markup).not.toContain(BRAND_LINK);
  });

  it("each card has a round «✕» «Прибрати з вподобаного», not inside the card's button", () => {
    const { render, html } = page();
    const view = render();
    expect(view.removeButtons).toHaveLength(2);
    for (const button of view.removeButtons) {
      expect(button.props.title).toBe(REMOVE);
      expect(button.props.className).toMatch(/removeButton/);
    }
    expect(favoritesTexts.removeLabel).toBe(REMOVE);
    expect(html().match(/aria-label="Прибрати з вподобаного"/g)).toHaveLength(
      2,
    );
    // The «✕» is a sibling of the card button, never nested in it.
    const cardA = view.cardOf("a");
    expect(
      elements(cardA?.props.children).some((child) => child.type === "button"),
    ).toBe(false);
  });

  it("a click on the card, Enter or Space opens the full card", () => {
    const { render, click } = page();
    const card = render().cardOf("a");
    expect(card?.props.role).toBe("button");
    expect(card?.props["aria-label"]).toBe("Відкрити картку: Сукня льняна");
    click(card);
    expect(render().modal.props.product).toEqual(dress);

    const { render: render2 } = page();
    const space = { key: " ", preventDefault: vi.fn() };
    (render2().cardOf("b")?.props.onKeyDown as (e: typeof space) => void)(
      space,
    );
    expect(space.preventDefault).toHaveBeenCalledOnce();
    expect(render2().modal.props.product).toEqual(shirt);
  });
});

describe("«Вподобане»: the «✕» removes the product", () => {
  it("removes it at once, updates the counter and never opens the card", () => {
    const { render, click, onRemove } = page();
    expect(render().counter?.props.children).toBe(
      favoritesLimitTexts.counter(2, LIMIT),
    );

    const event = click(render().removeOf("a"));
    expect(event.stopPropagation).toHaveBeenCalledOnce();
    expect(onRemove).toHaveBeenCalledExactlyOnceWith("a");

    const after = render();
    expect(after.cardOf("a")).toBeUndefined();
    expect(after.cardOf("b")).toBeDefined();
    expect(after.removeButtons).toHaveLength(1);
    expect(after.counter?.props.children).toBe(
      favoritesLimitTexts.counter(1, LIMIT),
    );
    expect(after.modal.props.product).toBeNull();
  });

  it("moves the focus to the next card, then the previous one, then the title", () => {
    const { render, click, requestFocus } = page();
    click(render().removeOf("a"));
    expect(requestFocus).toHaveBeenLastCalledWith({ kind: "card", id: "b" });

    const second = page();
    second.click(second.render().removeOf("b"));
    expect(second.requestFocus).toHaveBeenLastCalledWith({
      kind: "card",
      id: "a",
    });
    second.click(second.render().removeOf("a"));
    expect(second.requestFocus).toHaveBeenLastCalledWith({ kind: "title" });
    expect(second.render().counter?.props.children).toBe(
      favoritesLimitTexts.counter(0, LIMIT),
    );
  });
});

describe("«Вподобане»: the full card over the page", () => {
  it("has only its «×»: no ♥ from the list", () => {
    const { render, click } = page();
    click(render().cardOf("a"));
    expect(render().modal.props.heart).toBeUndefined();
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
