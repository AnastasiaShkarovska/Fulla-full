import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Cart, CartLine, FeedCard } from "../../api/types";
import { feedQueryKey } from "../../shared/feedQuery";
import { ProductModalView } from "../../shared/SavedProducts/ProductModal";
import { closeAction } from "../catalog/productParam";
import { layoutClassName } from "../../shared/Layout";
import { cartTexts as t } from "../../shared/messages.uk";
import { CartView, LineName, LinePhoto } from "./CartPage";

const css = readFileSync("src/features/cart/CartPage.module.css", "utf8");

function line(id: string, quantity: number): CartLine {
  return {
    variantId: id,
    productId: `p-${id}`,
    name: "Блуза з високою стійкою",
    brandName: "CHER'17",
    photoUrl: "https://cdn.example.com/a.jpg",
    size: "M",
    color: "сірий",
    priceUah: 2299,
    quantity,
    lineTotalUah: 2299 * quantity,
  };
}

const cart: Cart = {
  groups: [
    {
      brandName: "CHER'17",
      items: [line("v1", 1), line("v2", 2)],
      subtotalUah: 2299 * 3,
    },
  ],
  totalUah: 2299 * 3,
  itemCount: 3,
  readyForCheckout: true,
};

function render(value: Cart): string {
  return renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <CartView cart={value} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The feed card of line `v1` (product `p-v1`), as GET /api/feed gives it. */
const feedCard: FeedCard = {
  id: "p-v1",
  name: "Блуза з високою стійкою",
  brandName: "CHER'17",
  priceUah: 2299,
  photoUrl: "https://cdn.example.com/a.jpg",
  productUrl: "https://cher17.com/bluza",
  brandStoreCities: [],
};

/** /cart at `path` with the feed already loaded (the catalogue's cache). */
function renderWithFeed(path: string, feed: FeedCard[] = [feedCard]): string {
  const client = new QueryClient();
  client.setQueryData(feedQueryKey, {
    items: feed,
    total: feed.length,
    complete: true,
  });
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <CartView cart={cart} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

type AnyProps = Record<string, unknown> & { children?: ReactNode };

/** Every element of a hook-free tree; function components are expanded. */
function elements(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<AnyProps>(node)) return [];
  const own = [node, ...elements(node.props.children)];
  if (typeof node.type === "function") {
    const render = node.type as (props: AnyProps) => ReactNode;
    return [...own, ...elements(render(node.props))];
  }
  return own;
}

/** The text inside the open product card's <dialog>, or "" when it shows nothing. */
function dialogOf(html: string): string {
  return /<dialog[\s\S]*?<\/dialog>/.exec(html)?.[0] ?? "";
}

/** The rules of one selector in the CSS (the first block, or the one inside `media`). */
function rule(selector: string, media?: string): string {
  const from = media === undefined ? css : css.slice(css.indexOf(media));
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return (
    new RegExp(`(^|\\n)\\s*${escaped} \\{([^}]*)\\}`).exec(from)?.[2] ?? ""
  );
}

describe("/cart: responsive layout", () => {
  it("has the catalogue's wide container", () => {
    expect(layoutClassName("/cart", true)).toBe("layout layout--wide");
    const layout = readFileSync("src/shared/Layout.tsx", "utf8");
    expect(layout).toMatch(/pathname === "\/cart"/);
    // No narrower column of its own inside it: the heading starts at the container's edge.
    expect(rule(".page")).not.toMatch(/max-width/);
  });

  it("desktop: the list and a 360px sticky «Разом», 32px apart; tablet and phone: one column", () => {
    expect(rule(".layout")).toMatch(/grid-template-columns: minmax\(0, 1fr\);/);
    const desktop = "@media (min-width: 1024px)";
    expect(rule(".layout", desktop)).toMatch(
      /grid-template-columns: minmax\(0, 1fr\) 360px;\s*gap: var\(--space-4\);/,
    );
    expect(rule(".summary", desktop)).toMatch(/position: sticky;/);
  });

  it("the photo: 88px on a phone, 120×160 from the tablet, cover", () => {
    expect(rule(".photo")).toMatch(/width: 88px;/);
    expect(rule(".photo")).toMatch(/object-fit: cover;/);
    const tablet = "@media (min-width: 768px)";
    expect(rule(".photo", tablet)).toMatch(/width: 120px;\s*height: 160px;/);
  });

  it("the quantity is one white pill, «−», the number, «+», all 44px high", () => {
    expect(rule(".stepper")).toMatch(/height: 44px;/);
    expect(rule(".stepper")).toMatch(/border-radius: var\(--radius-pill\);/);
    expect(rule(".stepper")).toMatch(
      /background-color: var\(--color-surface\);/,
    );
    expect(rule(".page .step")).toMatch(/width: 44px;\s*height: 44px;/);
    expect(rule(".page .step")).toMatch(/padding: 0;/);
    // Disabled: a gray sign on the same white, never the global gray box.
    expect(rule(".page .step:disabled")).toMatch(
      /background-color: var\(--color-surface\);/,
    );
  });

  it("«−» at 1 is not disabled and removes the line; at 2 it lowers the quantity", () => {
    const html = render(cart);
    const minus = [
      ...html.matchAll(/<button[^>]*_step_[^>]*>−<\/button>/g),
    ].map((m) => m[0]);
    expect(minus).toHaveLength(2);
    expect(minus[0]).toContain(`aria-label="${t.removeFromCart}"`);
    expect(t.removeFromCart).toBe("Видалити з кошика");
    expect(minus[1]).toContain(`aria-label="${t.decrease}"`);
    for (const button of minus) expect(button).not.toContain("disabled");
    expect(html.match(/_controls_/g)).toHaveLength(2);
  });

  it("«+» is disabled only at the known stock, with the note under the quantity", () => {
    const limited: Cart = {
      ...cart,
      groups: [
        {
          brandName: "CHER'17",
          items: [
            { ...line("v1", 2), stock: 2 },
            { ...line("v2", 7), stock: 7 },
            { ...line("v3", 3), stock: 9 },
            line("v4", 1),
          ],
          subtotalUah: 0,
        },
      ],
    };
    const html = render(limited);
    const plus = [
      ...html.matchAll(
        new RegExp(`<button[^>]*aria-label="${t.increase}"[^>]*>`, "g"),
      ),
    ].map((m) => m[0]);
    expect(plus.map((b) => b.includes("disabled"))).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(html).toContain("Залишилось 2 шт.");
    expect(html).toContain("Більше немає в наявності");
    expect(html.match(/_limit_/g)).toHaveLength(2);
    // The note goes in the quantity block, under the pill.
    expect(html).toMatch(/_stepper_[\s\S]*?<\/div><p class="[^"]*_limit_/);
  });

  it("active buttons are black with a black hover; disabled ones light gray, not-allowed", () => {
    expect(rule(".page .step")).toMatch(/color: var\(--color-primary\);/);
    expect(rule(".page .step")).toMatch(/cursor: pointer;/);
    expect(rule(".page .step:hover:not(:disabled)")).toMatch(
      /background-color: var\(--color-primary\);\s*color: var\(--color-on-primary\);/,
    );
    expect(rule(".page .step:disabled")).toMatch(
      /color: var\(--color-gray-border\);\s*cursor: not-allowed;/,
    );
  });

  it("«Оформити замовлення» fills the summary column on one line; the delivery note is a paragraph", () => {
    const html = render(cart);
    const button = /<a[^>]*href="\/checkout"[^>]*>([^<]*)</.exec(html);
    expect(button?.[0]).toContain("_checkout_");
    expect(button?.[1]).toBe(t.checkout);
    expect(rule(".page .checkout")).toMatch(/width: 100%;/);
    expect(rule(".page .checkout")).toMatch(/white-space: nowrap;/);
    expect(html).toMatch(
      new RegExp(`<p class="[^"]*_note_[^"]*">${t.delivery}`),
    );
    expect(rule(".note")).toMatch(/width: 100%;/);
  });
});

describe("/cart: the photo and the name open the product card", () => {
  const label = `aria-label="${t.openCard("Блуза з високою стійкою")}"`;

  it("a product of the feed: its photo and its name are buttons «Відкрити картку: …»", () => {
    expect(t.openCard("Блуза")).toBe("Відкрити картку: Блуза");
    const html = renderWithFeed("/cart");
    const buttons = [
      ...html.matchAll(/<button type="button" class="([^"]*)"[^>]*>/g),
    ].filter((match) => match[0].includes(label));
    // Line v1 only (product p-v1 is in the feed): the photo, then the name.
    expect(buttons.map((match) => match[1])).toEqual([
      expect.stringMatching(/_photoBox_.*_photoButton_/),
      expect.stringMatching(/_nameButton_/),
    ]);
    expect(html).toMatch(
      /_photoButton_[^>]*><img[^>]*_photo_[^>]*src="https:\/\/cdn.example.com\/a.jpg"/,
    );
    // Closed: the dialog is there but shows no card.
    expect(dialogOf(html)).not.toContain("Блуза");
  });

  it("a click on the photo or the name opens the card of that product", () => {
    const line1 = line("v1", 1);
    for (const Opener of [LinePhoto, LineName]) {
      const onOpen = vi.fn();
      const button = elements(
        <Opener line={line1} card={feedCard} onOpen={onOpen} />,
      ).find((element) => element.type === "button");
      expect(button?.props["aria-label"]).toBe(
        t.openCard("Блуза з високою стійкою"),
      );
      (button?.props.onClick as () => void)();
      expect(onOpen).toHaveBeenCalledWith("p-v1");
    }
  });

  it("opened (?product=<id>, as the click pushes it): the modal shows the product's name", () => {
    const dialog = dialogOf(renderWithFeed("/cart?product=p-v1"));
    expect(dialog).toContain('aria-modal="true"');
    expect(dialog).toContain("Блуза з високою стійкою");
    expect(dialog).toContain("2299 грн");
    expect(dialog).toContain(`aria-label="Закрити картку"`);
  });

  it("Esc (the dialog's cancel) closes it: one step back, so «Назад» does not reopen it", () => {
    const onClose = vi.fn();
    const preventDefault = vi.fn();
    // The view's root is the <dialog> (its children are not expanded: they have hooks).
    const dialog = ProductModalView({
      product: feedCard,
      onClose,
      titleId: "t",
      reduceMotion: true,
    });
    expect(dialog.type).toBe("dialog");
    (dialog.props as { onCancel: (event: unknown) => void }).onCancel({
      preventDefault,
    });
    expect(preventDefault).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
    // Opened by a click (pushed state) → back; from a shared link → ?product= removed.
    const params = new URLSearchParams("product=p-v1");
    expect(closeAction({ productModal: true }, params)).toEqual({
      kind: "back",
    });
    const replace = closeAction(null, params);
    expect(replace.kind === "replace" && replace.params.toString()).toBe("");
  });

  it("a product the feed does not have (unpublished): a plain photo and name, nothing opens", () => {
    const html = renderWithFeed("/cart?product=p-v1", []);
    expect(html).not.toContain("Відкрити картку");
    expect(html).not.toContain("_photoButton_");
    expect(html).toMatch(/<div class="[^"]*_photoBox_[^"]*"><img[^>]*_photo_/);
    expect(html).toMatch(/<p class="[^"]*_lineName_[^"]*">Блуза/);
    expect(dialogOf(html)).not.toContain("Блуза");
  });

  it("the look: a pointer and a visible focus ring", () => {
    expect(rule(".page .photoButton")).toMatch(/cursor: pointer;/);
    expect(rule(".page .nameButton")).toMatch(/cursor: pointer;/);
    expect(css).toMatch(
      /\.page \.photoButton:focus-visible,\s*\.page \.nameButton:focus-visible \{\s*outline: var\(--focus-ring-width\) solid var\(--color-accent\);/,
    );
  });
});

describe("/cart: the prices are a step bigger", () => {
  it("the unit price and the line total: --font-size-lg (was the inherited --font-size-md)", () => {
    expect(rule(".price")).toMatch(/font-size: var\(--font-size-lg\);/);
    expect(rule(".lineTotal")).toMatch(/font-size: var\(--font-size-lg\);/);
    expect(css).not.toMatch(/font-size: \d+px/);
    // At 320px «Видалити» may still move under the quantity and the total, never mid-word.
    expect(rule(".controls")).toMatch(/flex-wrap: wrap;/);
    expect(rule(".lineTotal")).toMatch(/white-space: nowrap;/);
  });
});
