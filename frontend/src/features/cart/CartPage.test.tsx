import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Cart, CartLine } from "../../api/types";
import { layoutClassName } from "../../shared/Layout";
import { cartTexts as t } from "../../shared/messages.uk";
import { CartView } from "./CartPage";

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

/** The rules of one selector in the CSS (the first block, or the one inside `media`). */
function rule(selector: string, media?: string): string {
  const from = media === undefined ? css : css.slice(css.indexOf(media));
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return (
    new RegExp(`(^|\\n)\\s*${escaped} \\{([^}]*)\\}`).exec(from)?.[2] ?? ""
  );
}

describe("/cart: the title «Кошик»", () => {
  it("centred, a little higher (8px above, 32px below the page), 24px above the list", () => {
    expect(rule(".title")).toMatch(/text-align: center;/);
    expect(rule(".page")).toMatch(
      /padding-block: var\(--space-1\) var\(--space-4\);/,
    );
    expect(rule(".page")).toMatch(/gap: var\(--space-3\);/);
    // No breakpoint moves it back: one rule for the phone and the desktop.
    expect(css.match(/\.title \{/g)).toHaveLength(1);
    expect(css.match(/padding-block:/g)).toHaveLength(1);
  });

  it("the same h1 in both states: with items and an empty cart", () => {
    const empty: Cart = {
      groups: [],
      totalUah: 0,
      itemCount: 0,
      readyForCheckout: false,
    };
    for (const html of [render(cart), render(empty)]) {
      expect(html).toMatch(
        /<section class="[^"]*_page_[^"]*" aria-labelledby="cart-title"><h1 id="cart-title" class="[^"]*_title_[^"]*">/,
      );
    }
  });
});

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
