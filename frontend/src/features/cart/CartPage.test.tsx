import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Cart, CartLine } from "../../api/types";
import { layoutClassName } from "../../shared/Layout";
import {
  cartTexts as t,
  errorText,
  savedProductsTexts,
} from "../../shared/messages.uk";
import { CartView } from "./CartPage";

const css = readFileSync("src/features/cart/CartPage.module.css", "utf8");

function line(id: string, quantity: number): CartLine {
  return {
    variantId: id,
    productId: `p-${id}`,
    name: "Блуза з високою стійкою",
    brandName: "CHER'17",
    photoUrl: "https://cdn.example.com/a.jpg",
    productUrl: "https://cher17.example/blouse",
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

describe("/cart: a line that can't be bought now (PRODUCT_UNAVAILABLE)", () => {
  const blouse: CartLine = {
    ...line("v9", 1),
    name: "Блуза блакитного кольору зі шлейфом",
    brandName: "One By One",
    productUrl: "https://onebyone.example/blouse?ref=1#top",
    priceUah: 3200,
    lineTotalUah: 3200,
    problem: "PRODUCT_UNAVAILABLE",
  };
  /** One brand with only the unavailable line, one with a normal line. */
  const mixed: Cart = {
    groups: [
      { brandName: "One By One", items: [blouse], subtotalUah: 0 },
      { brandName: "CHER'17", items: [line("v1", 1)], subtotalUah: 2299 },
    ],
    totalUah: 2299,
    itemCount: 1,
    readyForCheckout: false,
  };
  /** The markup of one line (its <li>). */
  const lineOf = (html: string, name: string) =>
    new RegExp(`<li[^>]*>(?:(?!</li>).)*${name}(?:(?!</li>).)*</li>`, "s").exec(
      html,
    )?.[0] ?? "";

  it("no quantity, the message, «Перейти на сайт бренду» (UTM, new tab) and «Видалити»", () => {
    const item = lineOf(render(mixed), blouse.name);
    expect(item).not.toContain("_stepper_");
    expect(item).not.toContain(`aria-label="${t.increase}"`);
    expect(item).toContain(errorText("PRODUCT_UNAVAILABLE"));
    const link = /<a [^>]*>([^<]*)<\/a>/.exec(item);
    expect(link?.[1]).toBe(savedProductsTexts.goToBrandSite);
    expect(link?.[0]).toContain(
      'href="https://onebyone.example/blouse?ref=1&amp;utm_source=fulla#top"',
    );
    expect(link?.[0]).toContain('target="_blank"');
    expect(link?.[0]).toContain('rel="noopener noreferrer"');
    // The link comes under the message.
    expect(item.indexOf(errorText("PRODUCT_UNAVAILABLE"))).toBeLessThan(
      item.indexOf(savedProductsTexts.goToBrandSite),
    );
    expect(item).toMatch(
      new RegExp(`<button[^>]*aria-label="${t.removeLabel(blouse.name)}"`),
    );
    expect(item).not.toMatch(/<button[^>]*_remove_[^>]*disabled/);
  });

  it("its line total is gray and struck through; a normal line's is not", () => {
    const html = render(mixed);
    expect(lineOf(html, blouse.name)).toMatch(
      /<s class="[^"]*_lineTotal_[^"]*_excluded_[^"]*">3200 грн<\/s>/,
    );
    const normal = lineOf(html, "Блуза з високою стійкою");
    expect(normal).toMatch(/<span class="_lineTotal_\w+">2299 грн<\/span>/);
    expect(normal).not.toContain("_excluded_");
    expect(rule(".excluded")).toMatch(/color: var\(--color-text-muted\);/);
    expect(rule(".excluded")).toMatch(/text-decoration: line-through;/);
  });

  it("a brand with only unavailable lines shows no «Разом у бренду»; the other brand does", () => {
    const html = render(mixed);
    const subtotals = [
      ...html.matchAll(
        new RegExp(
          `${t.brandSubtotal}(?:<!-- -->)?: (?:<!-- -->)?([^<]*)`,
          "g",
        ),
      ),
    ].map((m) => m[1]);
    expect(subtotals).toEqual(["2299 грн"]);
    expect(html).not.toContain(">0 грн<");
  });

  it("«Оформити замовлення» is disabled and explained", () => {
    const html = render(mixed);
    expect(html).not.toContain('href="/checkout"');
    const button = /<button[^>]*_checkout_[^>]*>/.exec(html)?.[0] ?? "";
    expect(button).toContain("disabled");
    expect(button).toContain('aria-describedby="cart-fix-problems"');
    expect(html).toMatch(
      new RegExp(`<p id="cart-fix-problems"[^>]*>${t.fixProblems}</p>`),
    );
  });

  it("an OUT_OF_STOCK line keeps its quantity (to lower it) and gets no brand link", () => {
    const short: Cart = {
      ...mixed,
      groups: [
        {
          brandName: "CHER'17",
          items: [{ ...line("v1", 3), stock: 1, problem: "OUT_OF_STOCK" }],
          subtotalUah: 0,
        },
      ],
    };
    const html = render(short);
    expect(html).toContain("_stepper_");
    expect(html).not.toContain(savedProductsTexts.goToBrandSite);
    expect(html).toContain("_excluded_");
  });
});
