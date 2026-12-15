import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { ProductVariant } from "../../api/types";
import { ApiError } from "../../api/client";
import { cartTexts as t, errorText } from "../messages";
import {
  ADDED_VISIBLE_MS,
  cartChoiceOf,
  SizePickerView,
  StatusLine,
  type CartChoiceDeps,
  type CartMessage,
  type SizePickerState,
} from "./AddToCart";

// «Додати в кошик» (ADR-0029): with no size chosen on the card a small window «ОБЕРІТЬ РОЗМІР»;
// a size there goes into the cart at once; a green «✓ Товар додано до кошика» under the button.

const s: ProductVariant = {
  id: "v-s",
  size: "S",
  color: "",
  available: true,
  stock: 2,
};
const m: ProductVariant = {
  id: "v-m",
  size: "M",
  color: "",
  available: true,
  stock: 7,
};
const l: ProductVariant = {
  id: "v-l",
  size: "L",
  color: "",
  available: false,
  stock: 0,
};
const CLOSED: SizePickerState = { open: false, pendingId: null, error: null };

type Callbacks = Parameters<CartChoiceDeps["mutate"]>[1];

/** cartChoiceOf with fake state: what was set, and the last «add» request. */
function harness(
  variants: readonly ProductVariant[],
  options: { chosenId?: string | null; pending?: boolean } = {},
) {
  const state = {
    chosenId: options.chosenId ?? null,
    message: null as CartMessage,
    picker: CLOSED,
  };
  const requests: { variantId: string; callbacks: Callbacks }[] = [];
  const mutate = vi.fn((input: { variantId: string }, callbacks: Callbacks) => {
    requests.push({ variantId: input.variantId, callbacks });
  });
  const choice = () =>
    cartChoiceOf({
      variants,
      chosenId: state.chosenId,
      message: state.message,
      picker: state.picker,
      pending: options.pending ?? false,
      mutate,
      setChosenId: (id) => (state.chosenId = id),
      setMessage: (message) => (state.message = message),
      setPicker: (picker) => (state.picker = picker),
    });
  return { state, mutate, requests, choice };
}

type AnyProps = Record<string, unknown> & { children?: ReactNode };

function all(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(all);
  if (!isValidElement<AnyProps>(node)) return [];
  return [node, ...all(node.props.children)];
}

const pickerView = (
  picker: SizePickerState,
  extra: Partial<Parameters<typeof SizePickerView>[0]> = {},
) =>
  SizePickerView({
    picker,
    variants: [s, m, l],
    titleId: "t",
    onPick: () => {},
    onClose: () => {},
    ...extra,
  });

describe("«Додати в кошик» without a size chosen", () => {
  it("opens the size window and sends nothing yet", () => {
    const h = harness([s, m, l]);
    h.choice().submit();
    expect(h.state.picker).toEqual({
      open: true,
      pendingId: null,
      error: null,
    });
    expect(h.mutate).not.toHaveBeenCalled();
  });

  it("a size in the window: added at once with its variantId; the window closes; the green line", () => {
    const h = harness([s, m, l]);
    h.choice().submit();
    h.choice().pick("v-m");
    expect(h.requests.map((r) => r.variantId)).toEqual(["v-m"]);
    // While the request is on its way: the spinner on M, the window still open.
    expect(h.state.picker).toEqual({
      open: true,
      pendingId: "v-m",
      error: null,
    });
    h.requests[0]!.callbacks.onSuccess();
    expect(h.state.picker.open).toBe(false);
    expect(h.state.message).toEqual({ kind: "added" });
    // The card shows the size that went into the cart.
    expect(h.state.chosenId).toBe("v-m");
  });

  it("a failure keeps the window open with the error under the sizes; another size can be tried", () => {
    const h = harness([s, m, l]);
    h.choice().submit();
    h.choice().pick("v-s");
    h.requests[0]!.callbacks.onError(new ApiError(409, "OUT_OF_STOCK"));
    expect(h.state.picker).toEqual({
      open: true,
      pendingId: null,
      error: errorText("OUT_OF_STOCK"),
    });
    expect(h.state.message).toBeNull();
    const html = renderToString(pickerView(h.state.picker));
    expect(html).toContain(`role="alert">${errorText("OUT_OF_STOCK")}</p>`);
    h.choice().pick("v-m");
    expect(h.requests.map((r) => r.variantId)).toEqual(["v-s", "v-m"]);
    // The error goes while the next size is being added.
    expect(h.state.picker.error).toBeNull();
  });

  it("no second request while one is on its way; ✕ / Esc then wait too", () => {
    const h = harness([s, m], { pending: true });
    h.state.picker = { open: true, pendingId: "v-s", error: null };
    h.choice().pick("v-m");
    h.choice().closePicker();
    expect(h.mutate).not.toHaveBeenCalled();
    expect(h.state.picker.open).toBe(true);
  });
});

describe("«Додати в кошик» without the window", () => {
  it("a size already chosen on the card: added at once", () => {
    const h = harness([s, m, l], { chosenId: "v-s" });
    h.choice().submit();
    expect(h.state.picker.open).toBe(false);
    expect(h.requests.map((r) => r.variantId)).toEqual(["v-s"]);
    h.requests[0]!.callbacks.onSuccess();
    expect(h.state.message).toEqual({ kind: "added" });
  });

  it("one size only (or «One size»): added at once", () => {
    const one: ProductVariant = {
      id: "v-1",
      size: "ONE SIZE",
      color: "",
      available: true,
    };
    const h = harness([one]);
    h.choice().submit();
    expect(h.state.picker.open).toBe(false);
    expect(h.requests.map((r) => r.variantId)).toEqual(["v-1"]);
  });
});

describe("the size window", () => {
  const open: SizePickerState = { open: true, pendingId: null, error: null };

  it("a labelled modal dialog: «Оберіть розмір» in the headings' font, ✕ in the corner", () => {
    const html = renderToString(pickerView(open));
    const dialog = /^<dialog[^>]*>/.exec(html)?.[0] ?? "";
    expect(dialog).toContain('role="dialog"');
    expect(dialog).toContain('aria-modal="true"');
    expect(dialog).toContain('aria-labelledby="t"');
    expect(html).toMatch(new RegExp(`<h2 id="t"[^>]*>${t.chooseSize}</h2>`));
    expect(html).toContain(`aria-label="${t.closeSizePicker}"`);
    const css = readFileSync("src/shared/cart/AddToCart.module.css", "utf8");
    const title = /\n\.pickerTitle \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(title).toContain("font-family: var(--font-heading);");
    expect(title).toContain("text-transform: uppercase;");
  });

  it("round sizes; a sold-out one grey, struck through and disabled; «Залишилось N» for ≤ 3", () => {
    const sizes = all(pickerView(open)).filter(
      (e) => e.type === "button" && e.props["data-available"] !== undefined,
    );
    expect(sizes.map((b) => b.props.disabled)).toEqual([false, false, true]);
    expect(sizes[2]!.props["data-available"]).toBe(false);
    const html = renderToString(pickerView(open));
    expect(html).toContain(`>${t.leftCount(2)}</span>`);
    expect(html).not.toContain(t.leftCount(7));
    expect(html).not.toContain(t.leftCount(0));
    const css = readFileSync("src/shared/cart/AddToCart.module.css", "utf8");
    expect(css).toMatch(
      /\.pickerSize,[^{]*\{[^}]*border-radius: var\(--radius-pill\);/,
    );
    expect(css).toMatch(
      /\.pickerSize\[data-available="false"\],[^{]*\{[^}]*text-decoration: line-through;/,
    );
  });

  it("the focus starts on the first size in stock", () => {
    const firstRef = { current: null };
    const withRef = all(
      pickerView(open, { variants: [l, s, m], firstRef }),
    ).filter((e) => e.props.ref === firstRef);
    expect(withRef).toHaveLength(1);
    expect(withRef[0]!.props.children).toContain("S");
  });

  it("a click on a size picks it; while it is added, a spinner on it and the others disabled", () => {
    const onPick = vi.fn();
    const button = all(pickerView(open, { onPick })).find(
      (e) =>
        e.type === "button" &&
        e.props["data-available"] !== undefined &&
        renderToString(e).includes(">M<"),
    );
    (button?.props.onClick as () => void)();
    expect(onPick).toHaveBeenCalledWith("v-m");
    const busy = all(
      pickerView({ open: true, pendingId: "v-s", error: null }),
    ).filter(
      (e) => e.type === "button" && e.props["data-available"] !== undefined,
    );
    expect(busy.map((b) => b.props.disabled)).toEqual([false, true, true]);
    expect(busy[0]!.props["aria-busy"]).toBe(true);
    expect(renderToString(busy[0]!)).toMatch(/_spinner_/);
  });

  it("Esc, ✕ and a click on the backdrop close it; a click inside does not", () => {
    const onClose = vi.fn();
    const tree = all(pickerView(open, { onClose }));
    const dialog = tree[0]!;
    const cancel = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
    (dialog.props.onCancel as (e: unknown) => void)(cancel);
    expect(cancel.preventDefault).toHaveBeenCalled();
    // Only this window: ProductModal around it stays open.
    expect(cancel.stopPropagation).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
    const target = {};
    const click = (inside: boolean) =>
      (dialog.props.onClick as (e: unknown) => void)({
        target: inside ? {} : target,
        currentTarget: target,
        stopPropagation: () => {},
      });
    click(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    click(false);
    expect(onClose).toHaveBeenCalledTimes(2);
    const close = tree.find(
      (e) => e.type === "button" && e.props["aria-label"] === t.closeSizePicker,
    );
    (close?.props.onClick as () => void)();
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("a bottom sheet on a phone", () => {
    const css = readFileSync("src/shared/cart/AddToCart.module.css", "utf8");
    const phone = css.slice(css.lastIndexOf("@media (max-width: 767px)"));
    expect(phone).toMatch(/\.picker \{[^}]*margin: auto 0 0;/);
  });
});

describe("«✓ Товар додано до кошика · Перейти до кошика»", () => {
  it("green, with a tick, a link to /cart, read out politely; gone after 4 s", () => {
    const html = renderToString(
      <MemoryRouter>
        <StatusLine message={{ kind: "added" }} />
      </MemoryRouter>,
    );
    expect(html).toContain('aria-live="polite"');
    expect(html).toMatch(/<span class="[^"]*_added_[^"]*"><svg[^>]*>/);
    expect(html.replaceAll("<!-- -->", "")).toContain(`${t.added} · <a`);
    expect(html).toContain(`href="/cart"`);
    expect(html).toContain(`>${t.goToCart}</a>`);
    expect(t.added).toBe("Товар додано до кошика");
    expect(ADDED_VISIBLE_MS).toBe(4000);
    const css = readFileSync("src/shared/cart/AddToCart.module.css", "utf8");
    // Sage, like «Знайти» of the header (readable on every theme: themeContrast.test.ts).
    expect(css).toMatch(/\n\.added \{[^}]*color: var\(--color-sage-text\);/);
    const tokens = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokens).toContain("--color-sage-text: var(--color-sage);");
  });
});
