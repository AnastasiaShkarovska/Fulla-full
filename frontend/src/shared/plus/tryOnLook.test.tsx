import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { FeedCard } from "../../api/types";
import { plusTexts as t } from "../messages";
import { lockPageScroll } from "../modalControl";
import { ProductModal } from "../SavedProducts/ProductModal";
import { CompleteTheLookView } from "./CompleteTheLook";
import { TryOnActionsView, TryOnCardOverlay, TryOnDialogView } from "./TryOn";
import { TryOnPickContext } from "./tryOnPick";
import {
  createTryOnResults,
  showThing,
  type TryOnRequestFn,
} from "./tryOnResults";

// «Доповни образ» in «Приміряй річ на собі»: a picked thing is tried on in the same window;
// nothing navigates, the swipe feed under the window is never touched.

const card = (id: string, name: string): FeedCard => ({
  id,
  name,
  brandName: "Бренд",
  priceUah: 1200,
  photoUrl: `https://img.example/${id}.jpg`,
  productUrl: `https://brand.example/${id}`,
});

const skirt = card("skirt", "Спідниця міді");
const shirt = card("shirt", "Сорочка біла");
const top = card("top", "Топ чорний");
const noop = () => {};

type AnyProps = Record<string, unknown> & { children?: ReactNode };

/** Every element of a tree (function components are not entered) that matches. */
function findAll(
  node: ReactNode,
  match: (element: ReactElement<AnyProps>) => boolean,
): ReactElement<AnyProps>[] {
  if (Array.isArray(node))
    return node.flatMap((child) => findAll(child, match));
  if (!isValidElement<AnyProps>(node)) return [];
  const here = match(node) ? [node] : [];
  return [...here, ...findAll(node.props.children, match)];
}

/** The element tree of a hook-free view (its own function called, its children not). */
function tree(element: ReactElement): ReactNode {
  const render = element.type as (props: unknown) => ReactNode;
  return render(element.props);
}

/** A fake POST /api/try-on: counts the requests, answers at once. */
function fakeRequest() {
  return vi.fn<TryOnRequestFn>(async (productId) => ({
    blob: new Blob([productId]),
    mode: "external",
  }));
}

function results(request = fakeRequest()) {
  let n = 0;
  return {
    request,
    store: createTryOnResults(request, {
      create: () => `blob:${(n += 1)}`,
      revoke: noop,
    }),
  };
}

describe("a click on a thing in «Доповни образ»", () => {
  const look = (onOpen: (c: FeedCard) => void, onPick: (c: FeedCard) => void) =>
    tree(
      <CompleteTheLookView
        productName={skirt.name}
        items={[shirt, top]}
        onOpen={onOpen}
        onPick={onPick}
        titleId="look"
      />,
    );

  const press = (node: ReactNode, attribute: string, id: string) => {
    const [button] = findAll(node, (el) => el.props[attribute] === id);
    expect(button?.type).toBe("button");
    const focus = vi.fn();
    (button?.props.onClick as (event: unknown) => void)({
      currentTarget: { focus },
    });
    return focus;
  };

  it("its photo opens the card and takes the focus; nothing is tried on", () => {
    const onOpen = vi.fn();
    const onPick = vi.fn();
    const focus = press(look(onOpen, onPick), "data-look-open", "shirt");
    expect(onOpen.mock.calls).toEqual([[shirt]]);
    expect(onPick).not.toHaveBeenCalled();
    // The card gives the focus back to what had it: the photo.
    expect(focus).toHaveBeenCalledTimes(1);
  });

  it("«Приміряти» tries it on; no card is opened", () => {
    const onOpen = vi.fn();
    const onPick = vi.fn();
    press(look(onOpen, onPick), "data-look-try-on", "top");
    expect(onPick.mock.calls).toEqual([[top]]);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("frames the picked one and says «Приміряється» on it", () => {
    const html = renderToString(
      <CompleteTheLookView
        productName={skirt.name}
        items={[shirt, top]}
        onOpen={noop}
        selectedId="top"
        onPick={noop}
        titleId="look"
      />,
    );
    expect(html.match(/data-selected="true"/g)).toHaveLength(1);
    expect(html).toMatch(
      /aria-pressed="true" data-look-try-on="top"[^>]*>Приміряється/,
    );
    expect(html).toMatch(
      /aria-pressed="false" data-look-try-on="shirt"[^>]*>Приміряти/,
    );
  });

  it("the window and «Доповни образ» never navigate, never touch ?product= or the feed", () => {
    const tryOn = readFileSync("src/shared/plus/TryOn.tsx", "utf8");
    const session = tryOn.slice(tryOn.indexOf("function TryOnDialog("));
    expect(session).not.toMatch(
      /navigate\(|useNavigate|useLocation|setSearchParams/,
    );
    expect(tryOn).not.toContain("withProduct");
    const look = readFileSync("src/shared/plus/CompleteTheLook.tsx", "utf8");
    expect(look).not.toMatch(/navigate|useSearchParams|<Link/);
  });
});

describe("the pictures of one window (tryOnResults)", () => {
  it("a picked suggestion is tried on with POST /api/try-on, once", async () => {
    const { store, request } = results();
    expect(showThing(store, "skirt").needsRequest).toBe(true);
    await store.load("skirt");
    expect(showThing(store, "shirt")).toEqual({
      state: { kind: "loading" },
      needsRequest: true,
    });
    await Promise.all([store.load("shirt"), store.load("shirt")]);
    expect(request.mock.calls.map(([id]) => id)).toEqual(["skirt", "shirt"]);
    // Picked again: the picture at once, no new request.
    expect(showThing(store, "shirt").needsRequest).toBe(false);
    await store.load("shirt");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("an addon is tried on WITH the first thing, under its own key «base:addon»", async () => {
    const { store, request } = results();
    await store.load("skirt");
    await store.load("shirt", "skirt");
    expect(request.mock.calls[1]?.[0]).toBe("shirt");
    expect(request.mock.calls[1]?.[2]).toBe("skirt");
    // The shirt alone is another picture; the pair is ready at once.
    expect(showThing(store, "shirt").needsRequest).toBe(true);
    expect(showThing(store, "shirt", "skirt").needsRequest).toBe(false);
    // Another addon replaces it: a new pair, the first one stays ready.
    await store.load("top", "skirt");
    expect(showThing(store, "shirt", "skirt").needsRequest).toBe(false);
    expect(request).toHaveBeenCalledTimes(3);
    store.forget("shirt", "skirt");
    expect(showThing(store, "shirt", "skirt").needsRequest).toBe(true);
    expect(showThing(store, "skirt").needsRequest).toBe(false);
  });

  it("«×» shows the first picture again without a request", async () => {
    const { store, request } = results();
    const first = await store.load("skirt");
    await store.load("shirt", "skirt");
    const back = showThing(store, "skirt");
    expect(back).toEqual({
      state: { kind: "done", url: first.url, mode: "external" },
      needsRequest: false,
    });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("switching away does not cancel the first request: back finds it ready", async () => {
    let finish: (value: { blob: Blob; mode: string | null }) => void = noop;
    const request = vi.fn((id: string) =>
      id === "skirt"
        ? new Promise<{ blob: Blob; mode: string | null }>((resolve) => {
            finish = resolve;
          })
        : Promise.resolve({ blob: new Blob([id]), mode: "demo" }),
    );
    const { store } = results(request);
    const first = store.load("skirt");
    await store.load("shirt");
    finish({ blob: new Blob(["skirt"]), mode: "external" });
    await first;
    expect(showThing(store, "skirt").needsRequest).toBe(false);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("«Спробувати ще раз» asks again; closing frees every picture", async () => {
    const revoke = vi.fn();
    const request = fakeRequest();
    const store = createTryOnResults(request, {
      create: () => "blob:x",
      revoke,
    });
    await store.load("skirt");
    store.forget("skirt");
    expect(showThing(store, "skirt").needsRequest).toBe(true);
    await store.load("skirt");
    expect(request).toHaveBeenCalledTimes(2);
    store.clear();
    expect(revoke).toHaveBeenCalledTimes(2);
    expect(store.get("skirt")).toBeUndefined();
  });

  it("closing the window cancels a request still running", async () => {
    let signal: AbortSignal | undefined;
    const store = createTryOnResults(
      (_id, s) => {
        signal = s;
        return new Promise(noop);
      },
      { create: () => "blob:x", revoke: noop },
    );
    void store.load("skirt");
    store.clear();
    expect(signal?.aborted).toBe(true);
  });
});

describe("the window with a suggestion tried on", () => {
  const view = (extra: Partial<Parameters<typeof TryOnDialogView>[0]> = {}) =>
    renderToString(
      <TryOnDialogView
        titleId="t"
        productName={shirt.name}
        productPhotoUrl={shirt.photoUrl}
        photoUrl="/api/me/try-on-photo"
        state={{ kind: "done", url: "blob:1", mode: "external" }}
        onClose={noop}
        onRetry={noop}
        {...extra}
      />,
    );

  it("both things on the left: «1 · основна» and «2 · доповнення» with «×»", () => {
    const html = view({
      productName: skirt.name,
      productPhotoUrl: skirt.photoUrl,
      addOn: { name: shirt.name, photoUrl: shirt.photoUrl },
      onRemoveAddOn: noop,
    });
    expect(html).toContain('data-things="2"');
    expect(html.indexOf('src="https://img.example/skirt.jpg"')).toBeLessThan(
      html.indexOf('src="https://img.example/shirt.jpg"'),
    );
    expect(html).toContain(t.lookMainBadge);
    expect(html).toContain(t.lookAddOnBadge);
    expect(html).toContain(`aria-label="${t.lookRemoveAddOn}"`);
    // The names under the photos, the picture is of both.
    expect(html).toContain(`title="${skirt.name}"`);
    expect(html).toContain(`title="${shirt.name}"`);
    expect(html).toContain(`alt="Примірка: ${skirt.name} + ${shirt.name}"`);
    // No way back by text any more: «×» does it.
    expect(html).not.toContain("Повернутись до");
    expect(html).not.toContain("Доповнення до:");
  });

  it("the first thing alone: one figure, no badge, no «×»", () => {
    const html = view();
    expect(html).toContain('data-things="1"');
    expect(html).not.toContain(t.lookMainBadge);
    expect(html).not.toContain("data-remove-add-on");
  });

  it("«×» on the addon calls back to the first thing alone", () => {
    const onRemoveAddOn = vi.fn();
    const node = tree(
      <TryOnDialogView
        titleId="t"
        productName={skirt.name}
        productPhotoUrl={skirt.photoUrl}
        photoUrl="/p"
        state={{ kind: "loading" }}
        onClose={noop}
        onRetry={noop}
        addOn={{ name: shirt.name, photoUrl: shirt.photoUrl }}
        onRemoveAddOn={onRemoveAddOn}
      />,
    );
    const remove = findAll(node, (el) => el.props["data-remove-add-on"] === "");
    expect(remove).toHaveLength(1);
    (remove[0]?.props.onClick as () => void)();
    expect(onRemoveAddOn).toHaveBeenCalledTimes(1);
    const tryOn = readFileSync("src/shared/plus/TryOn.tsx", "utf8");
    expect(tryOn).toContain(
      "onRemoveAddOn={() => (middle !== null ? wear(null, card) : show(first))}",
    );
  });

  it("«Відкрити картку» and ♥ under the picture; the open card goes inside the window", () => {
    const html = view({
      actions: (
        <TryOnActionsView name={shirt.name} liked onOpen={noop} onLike={noop} />
      ),
      overlay: <section data-overlay="" />,
    });
    expect(html.indexOf(t.openCard)).toBeGreaterThan(html.indexOf("blob:1"));
    expect(html).toMatch(
      /aria-label="Сподобалось: «Сорочка біла»" aria-pressed="true"/,
    );
    // Inside the window's <dialog>: Esc there closes only the card, the feed stays under both.
    expect(html.indexOf("data-overlay")).toBeLessThan(
      html.lastIndexOf("</dialog>"),
    );
  });

  it("«Відкрити картку» opens the card through state, never the URL", () => {
    const onOpen = vi.fn();
    const node = tree(
      <TryOnActionsView
        name={shirt.name}
        liked={false}
        onOpen={onOpen}
        onLike={noop}
      />,
    );
    const open = findAll(node, (el) => el.props["data-open-card"] === "");
    (open[0]?.props.onClick as () => void)();
    expect(onOpen).toHaveBeenCalledTimes(1);
    const tryOn = readFileSync("src/shared/plus/TryOn.tsx", "utf8");
    expect(tryOn).toContain("onOpen={() => setOpenCard(card)}");
    expect(tryOn).toMatch(
      /overlay=\{\s*<TryOnCardOverlay\s+product=\{openCard\}\s+onClose=\{\(\) => setOpenCard\(null\)\}\s+onPick=\{show\}/,
    );
    expect(tryOn).toContain("onOpen={setOpenCard}");
  });

  it("closing the card only closes it: the window keeps the same picture", () => {
    const onClose = vi.fn();
    const onPick = vi.fn();
    const overlay = (product: FeedCard | null) =>
      tree(
        <TryOnCardOverlay
          product={product}
          onClose={onClose}
          onPick={onPick}
        />,
      );
    const [modal] = findAll(overlay(shirt), (el) => el.type === ProductModal);
    (modal?.props.onClose as () => void)();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onPick).not.toHaveBeenCalled();
    // The card is only the window's last child: with or without it the rest is the same.
    const marker = <i data-card="" />;
    const withCard = view({ overlay: marker });
    expect(withCard).toContain('src="blob:1"');
    expect(withCard.replace('<i data-card=""></i>', "")).toBe(view());
  });

  it("«Приміряти» of the open card closes it and tries the thing on in this window", () => {
    const calls: string[] = [];
    const node = tree(
      <TryOnCardOverlay
        product={shirt}
        onClose={() => calls.push("close")}
        onPick={(card) => calls.push(`pick ${card.id}`)}
      />,
    );
    const [provider] = findAll(
      node,
      (el) => (el.type as unknown) === TryOnPickContext,
    );
    (provider?.props.value as (card: FeedCard) => void)(shirt);
    expect(calls).toEqual(["close", "pick shirt"]);
    const tryOn = readFileSync("src/shared/plus/TryOn.tsx", "utf8");
    expect(tryOn).toContain(
      "else if (pickInWindow !== null) pickInWindow(card);",
    );
  });

  it("the page stays locked until both windows are closed, in any order", () => {
    for (const order of [
      [0, 1],
      [1, 0],
    ]) {
      const body = { style: { overflow: "auto" } };
      const unlocks = [lockPageScroll(body), lockPageScroll(body)];
      unlocks[order[0]!]!();
      unlocks[order[0]!]!();
      expect(body.style.overflow).toBe("hidden");
      unlocks[order[1]!]!();
      expect(body.style.overflow).toBe("auto");
    }
  });

  it("Esc in the open card is left to it: the window closes only on its own Esc", () => {
    const onClose = vi.fn();
    const node = tree(
      <TryOnDialogView
        titleId="t"
        productName={shirt.name}
        productPhotoUrl={shirt.photoUrl}
        photoUrl="/p"
        state={{ kind: "loading" }}
        onClose={onClose}
        onRetry={noop}
      />,
    );
    const dialog = findAll(node, (el) => el.type === "dialog")[0];
    const onCancel = dialog?.props.onCancel as (e: unknown) => void;
    const self = {};
    const event = (target: unknown) => ({
      target,
      currentTarget: self,
      stopPropagation: noop,
      preventDefault: noop,
    });
    onCancel(event({}));
    expect(onClose).not.toHaveBeenCalled();
    onCancel(event(self));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("the swipe feed under the windows", () => {
  it("is never reloaded or reshuffled: its deck depends on its queue only, not the URL", () => {
    const feed = readFileSync("src/features/feed/FeedPage.tsx", "utf8");
    // The order is drawn only when the cards or the style change, never from ?product=.
    expect(feed).not.toMatch(/product=|PRODUCT_PARAM|ProductModal/);
    const redraw = feed.slice(feed.indexOf("deck.source !== queueItems"));
    const condition = redraw.slice(0, redraw.indexOf(")"));
    expect(condition).not.toMatch(/location|search|product/i);
    const routes = readFileSync("src/routes.tsx", "utf8");
    expect(routes).not.toMatch(/key=\{/);
  });

  it("the title of the window is never clipped: it sticks to the top with room above", () => {
    const css = readFileSync("src/shared/plus/TryOn.module.css", "utf8");
    const head = css.slice(css.indexOf(".head {"));
    const rule = head.slice(0, head.indexOf("}"));
    expect(rule).toContain("position: sticky");
    expect(rule).toContain("top: 0");
    expect(rule).toContain("padding: var(--space-3)");
    const dialog = css.slice(css.indexOf(".dialog {"));
    expect(dialog.slice(0, dialog.indexOf("}"))).toContain("overflow-y: auto");
  });
});
