import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { AppConfig, Cart } from "../../api/types";
import { appConfigQueryKey } from "../../shared/appConfig";
import { cartQueryKey } from "../../shared/cart/cartApi";
import { cartTexts, checkoutTexts as t } from "../../shared/messages";
import type { ReactElement } from "react";
import { PageHeading } from "../../shared/PageHeading/PageHeading";
import { CheckoutHead, CheckoutPage } from "./CheckoutPage";

// /checkout looks like /cart (ADR-0029): the catalogue's container, the heading at its left
// edge in one line on a laptop, the steps and a ~360px sticky «Ваше замовлення» side by side
// from 1024px, «Ваше замовлення» folded above the steps on a tablet and a phone.

const cart: Cart = {
  groups: [
    {
      brandName: "Lileya",
      subtotalUah: 4800,
      items: [
        {
          variantId: "v1",
          productId: "p1",
          name: "Сукня льняна міді з довгою назвою, що займає більше одного рядка",
          brandName: "Lileya",
          photoUrl: "https://img.example/p1.jpg",
          productUrl: "https://brand.example/p",
          size: "M",
          color: "",
          priceUah: 2400,
          quantity: 2,
          lineTotalUah: 4800,
          available: true,
        },
      ],
    },
  ],
  totalUah: 4800,
  itemCount: 2,
  readyForCheckout: true,
};

function renderCheckout(): string {
  const client = new QueryClient();
  const config: AppConfig = { checkoutEnabled: true };
  client.setQueryData(appConfigQueryKey, config);
  client.setQueryData(cartQueryKey, cart);
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/checkout"]}>
        <CheckoutPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const css = readFileSync(
  "src/features/checkout/CheckoutPage.module.css",
  "utf8",
);
const layout = readFileSync("src/shared/Layout.tsx", "utf8");
// The fields are shared with «Дані для доставки» on /account.
const fieldsCss = readFileSync(
  "src/shared/delivery/DeliveryFields.module.css",
  "utf8",
);

/** The body of the first rule `selector {…}` inside `block` (or the whole file). */
const rule = (selector: string, block = css) =>
  new RegExp(`${selector.replace(/[.[\]"=]/g, "\\$&")} \\{([^}]*)\\}`).exec(
    block,
  )?.[1] ?? "";
const media = (query: string) => css.slice(css.indexOf(`@media (${query})`));

describe("/checkout: the layout of /cart", () => {
  it("the catalogue's wide container (layout--wide), like /cart and /search", () => {
    expect(layout).toMatch(
      /const isWide =[\s\S]*pathname === "\/checkout" \|\|[\s\S]*return \(/,
    );
  });

  it("the row of /cart: «← Повернутися до кошика» to /cart on the left, the h1 «Оформлення замовлення» in the middle", () => {
    expect(t.backToCart).toBe("Повернутися до кошика");
    const html = renderCheckout();
    expect(html).toMatch(
      /<section class="[^"]*_page_[^"]*" aria-labelledby="checkout-title"><div class="[^"]*_head_[^"]*"><a [^>]*href="\/cart"[^>]*>[\s\S]*?<span>Повернутися до кошика<\/span><\/a><h1 id="checkout-title" class="[^"]*_title_[^"]*">Оформлення замовлення<\/h1>/,
    );
    // The same component as /cart (shared/PageHeading), no title rules of its own.
    const head = CheckoutHead() as ReactElement<Record<string, unknown>>;
    expect(head.type).toBe(PageHeading);
    expect(head.props).toMatchObject({
      backTo: "/cart",
      backLabel: t.backToCart,
      title: t.title,
      titleId: "checkout-title",
    });
    expect(css).not.toMatch(/(^|\n)\s*\.(title|head|back)\b/);
    // The same distance from the header's bar as /cart.
    const cartCss = readFileSync(
      "src/features/cart/CartPage.module.css",
      "utf8",
    );
    const padding = /padding-block: [^;]+;/;
    expect(rule(".page").match(padding)?.[0]).toBe(cartCss.match(padding)?.[0]);
  });

  it("the empty state: the same row, no second link to the cart", () => {
    const client = new QueryClient();
    const config: AppConfig = { checkoutEnabled: true };
    client.setQueryData(appConfigQueryKey, config);
    client.setQueryData(cartQueryKey, { ...cart, readyForCheckout: false });
    const html = renderToString(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/checkout"]}>
          <CheckoutPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(html).toContain(t.emptyCart);
    expect(html).toContain('<h1 id="checkout-title"');
    expect(html.match(/href="\/cart"/g)).toHaveLength(1);
  });

  it("from 1024px: steps minmax(0, 1fr) and a sticky 360px column, 32px apart", () => {
    const desktop = media("min-width: 1024px");
    expect(rule(".layout", desktop)).toContain(
      "grid-template-columns: minmax(0, 1fr) 360px;",
    );
    expect(rule(".layout", desktop)).toContain("gap: var(--space-4);");
    expect(rule(".summary", desktop)).toContain("position: sticky;");
    expect(rule(".layout")).toContain("grid-template-columns: minmax(0, 1fr);");
  });

  it("below 1024px: «Ваше замовлення» folded above the steps, with the total", () => {
    const html = renderCheckout();
    expect(rule(".summary")).toContain("order: -1;");
    expect(html).toMatch(
      /<button[^>]*_summaryToggle_[^>]*aria-expanded="false"[^>]*>[\s\S]*?Ваше замовлення[\s\S]*?4800 грн/,
    );
    expect(html).toMatch(/_summaryBody_[^"]*" data-expanded="false"/);
    expect(rule('.summaryBody[data-expanded="false"]')).toContain(
      "display: none;",
    );
    expect(
      rule('.summaryBody[data-expanded="false"]', media("min-width: 1024px")),
    ).toContain("display: flex;");
  });

  it("«Ваше замовлення»: small heading, 56px photo, name in 2 lines, size × qty, price, «Разом» in one row", () => {
    const html = renderCheckout();
    expect(html).toMatch(
      /<h2 class="[^"]*_summaryHeading_[^"]*">Ваше замовлення<\/h2>/,
    );
    expect(rule(".summaryTitle")).toContain("font-size: var(--font-size-lg);");
    expect(rule(".summaryTitle")).toContain("overflow-wrap: normal;");
    expect(rule(".item")).toContain(
      "grid-template-columns: 56px minmax(0, 1fr) auto;",
    );
    expect(rule(".itemName")).toContain("-webkit-line-clamp: 2;");
    expect(html).toMatch(/_itemMeta_[^>]*>M<!-- --> × <!-- -->2<\/p>/);
    expect(html).toMatch(
      /_totalRow_[^>]*><span>Разом<\/span><span>4800 грн<\/span><\/p>/,
    );
    expect(rule(".totalRow")).toContain("justify-content: space-between;");
    expect(html).toMatch(new RegExp(`_note_[^>]*>${cartTexts.delivery}</p>`));
  });

  it("fields: one under another; Ім'я/Прізвище and Телефон/Email two in a row from 768px", () => {
    const html = renderCheckout();
    expect(html).toMatch(/class="[^"]*_fields_[^"]*_fieldsTwo_/);
    expect(rule(".fields", fieldsCss)).toContain(
      "grid-template-columns: minmax(0, 1fr);",
    );
    expect(
      rule(
        ".fieldsTwo",
        fieldsCss.slice(fieldsCss.indexOf("@media (min-width: 768px)")),
      ),
    ).toContain("grid-template-columns: repeat(2, minmax(0, 1fr));");
    // A long email scrolls inside the field, the frame stays.
    expect(rule(".fields .input", fieldsCss)).toContain("min-width: 0;");
  });

  it("«Далі» is the site's black button across the step card", () => {
    const html = renderCheckout();
    expect(html).toMatch(
      new RegExp(
        `<button type="button" class="[^"]*_primary_[^"]*_stepButton_[^"]*">${t.next}</button>`,
      ),
    );
    expect(rule(".page .stepButton")).toContain("width: 100%;");
  });
});
