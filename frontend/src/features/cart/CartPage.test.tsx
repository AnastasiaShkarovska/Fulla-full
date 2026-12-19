import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Cart, CartLine, FeedCard } from "../../api/types";
import { feedQueryKey } from "../../shared/feedQuery";
import { ProductModalView } from "../../shared/SavedProducts/ProductModal";
import { closeAction } from "../catalog/productParam";
import {
  RESULTS_SCROLL_STATE,
  wantsResultsScroll,
} from "../../shared/resultsScroll";
import { layoutClassName } from "../../shared/Layout";
import {
  CLEAR_CONFIRM_MS,
  createTwoStepConfirm,
} from "../../shared/twoStepConfirm";
import { cartQueryKey, createCartSync } from "../../shared/cart/cartSync";
import { cartTexts as t } from "../../shared/messages";
import {
  CartHead,
  nextRemoveTarget,
  CartLineMarkup,
  CartView,
  LineName,
  LinePhoto,
  otherSizes,
} from "./CartPage";
import { unavailableText } from "../../shared/cart/cartView";
import { cartTexts as enCartTexts } from "../../shared/messages.en";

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
    available: true,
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

describe("/cart: the title «Кошик»", () => {
  it("centred, ~14px under the header's bar (8px + the room above the capitals), 24px above the list", () => {
    // The header is the bar on /cart, its spacer the bar's height and no margin under it
    // (BuyerHeader, pinned): the page's own 8px is the whole distance to the title row.
    // The row itself: shared/PageHeading (pageHeading.test.tsx).
    expect(rule(".page")).toMatch(
      /padding-block: var\(--space-1\) var\(--space-4\);/,
    );
    const header = readFileSync("src/shared/BuyerHeader.module.css", "utf8");
    expect(header).toMatch(
      /\.header\[data-pinned\] \{\s*margin-bottom: 0;\s*\}/,
    );
    expect(rule(".page")).toMatch(/gap: var\(--space-3\);/);
    // No breakpoint changes the page's padding.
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
        /<section class="[^"]*_page_[^"]*" aria-labelledby="cart-title"><div class="[^"]*_head_[^"]*"><a [^>]*>[\s\S]*?<\/a><h1 id="cart-title" class="[^"]*_title_[^"]*" tabindex="-1">/,
      );
    }
  });
});

describe("/cart: «← Продовжити покупки»", () => {
  const empty: Cart = {
    groups: [],
    totalUah: 0,
    itemCount: 0,
    readyForCheckout: false,
  };
  /** The link of the row above the card. */
  const backOf = (html: string) =>
    /<a [^>]*_back_[^>]*>[\s\S]*?<\/a>/.exec(html)?.[0] ?? "";

  it("a link to the catalogue on /, named by its text, with a thin chevron SVG (no symbol)", () => {
    expect(t.continueShopping).toBe("Продовжити покупки");
    for (const html of [render(cart), render(empty)]) {
      const link = backOf(html);
      expect(link).toMatch(/^<a [^>]*href="\/"/);
      // Its accessible name is its text; the chevron is hidden from screen readers.
      expect(link).toContain(`<span>${t.continueShopping}</span>`);
      expect(link).toMatch(/<svg[^>]*aria-hidden="true"[^>]*>/);
      expect(link).toContain('d="M15 5l-7 7 7 7"');
      expect(link).not.toMatch(/[←‹]/);
      // A link, not «back» in the history.
      expect(link).not.toContain("<button");
    }
    // Once per page: the empty cart's own button goes to the swipe feed, not to the catalogue.
    expect(render(empty).match(/href="\/"/g)).toHaveLength(1);
    expect(render(empty)).toContain('href="/feed"');
  });

  it("goes straight to «Усі товари»: to / with RESULTS_SCROLL_STATE, as «Всі товари» of the menu", () => {
    // The shared row (shared/PageHeading), with the cart's link and title.
    const head = CartHead() as ReactElement<AnyProps>;
    expect(head.props.backTo).toBe("/");
    expect(head.props.backState).toBe(RESULTS_SCROLL_STATE);
    expect(wantsResultsScroll(head.props.backState)).toBe(true);
    expect(head.props.title).toBe(t.title);
    expect(head.props.focusableTitle).toBe(true);
    // No filters or category in the address: all the products.
    expect(String(head.props.backTo)).not.toMatch(/[?#]/);
    // The look and the row are the shared ones.
    expect(css).not.toMatch(/(^|\n)\.(head|back|title)\b/);
  });
});

describe("/cart: responsive layout", () => {
  it("has the catalogue's wide container", () => {
    expect(layoutClassName("/cart", true)).toBe(
      "layout layout--wide layout--buyer",
    );
    const layout = readFileSync("src/shared/Layout.tsx", "utf8");
    expect(layout).toMatch(/pathname === "\/cart"/);
    // No narrower column of its own inside it: the heading starts at the container's edge.
    expect(rule(".page")).not.toMatch(/max-width/);
  });

  it("desktop: the list and a sticky «Разом» ~60 / 40 (the summary ≥ 360px), 32px apart; tablet and phone: one column", () => {
    expect(rule(".layout")).toMatch(/grid-template-columns: minmax\(0, 1fr\);/);
    const desktop = "@media (min-width: 1024px)";
    expect(rule(".layout", desktop)).toMatch(
      /grid-template-columns: minmax\(0, 3fr\) minmax\(360px, 2fr\);\s*gap: var\(--space-4\);/,
    );
    expect(rule(".summary", desktop)).toMatch(/position: sticky;/);
    // The wider summary is not empty: the button fills it, «Разом» has its sum on the right.
    expect(rule(".page .card", "@media (min-width: 768px)")).toMatch(
      /padding: var\(--space-3\);/,
    );
    expect(rule(".page .checkout")).toMatch(/width: 100%;/);
    expect(rule(".summaryRow")).toMatch(/justify-content: space-between;/);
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

  it("«−» at 1 is not disabled and asks to remove the line; at 2 it lowers the quantity", () => {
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
    expect(rule(".note")).toMatch(/width: 100%;/);
  });
});

describe("/cart: the summary card", () => {
  const summaryOf = (html: string) => html.slice(html.indexOf("<aside"));

  it("top to bottom: «N товарів», «Товари … сума», «Доставка … за тарифами перевізника», the payer note", () => {
    const summary = summaryOf(render(cart));
    expect(summary).toMatch(
      new RegExp(`<h2 id="cart-summary-title"[^>]*>${t.itemsCount(3)}</h2>`),
    );
    expect(summary).toContain('aria-labelledby="cart-summary-title"');
    expect(summary).toMatch(
      new RegExp(`<dt>${t.itemsLabel}</dt><dd>6897(<!-- -->)? грн</dd>`),
    );
    expect(summary).toContain(
      `<dt>${t.deliveryLabel}</dt><dd>${t.deliveryValue}</dd>`,
    );
    expect(summary).toMatch(
      new RegExp(`<p class="[^"]*_note_[^"]*">${t.deliveryPayer}</p>`),
    );
    // The same content as /checkout's one-line note, only split.
    expect(t.delivery).toBe(
      "Доставка — за тарифами перевізника, оплачує отримувач",
    );
    const order = [
      t.itemsCount(3),
      t.itemsLabel,
      t.deliveryLabel,
      t.deliveryPayer,
      "_summarySpacer_",
      "_total_",
      t.checkout,
    ].map((part) => summary.indexOf(part));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((x, y) => x - y)).toEqual(order);
  });

  it("the big total is visible and reads «Разом: 6897 грн»; no visible «Разом»", () => {
    const summary = summaryOf(render(cart));
    const total = /<p class="[^"]*_total_[^"]*">(.*?)<\/p>/.exec(summary);
    expect(total).not.toBeNull();
    const text = total![1]!.replace(/<!-- -->/g, "");
    expect(text).toMatch(
      new RegExp(
        `^<span class="[^"]*_visuallyHidden_[^"]*">${t.total}: </span>6897 грн$`,
      ),
    );
    expect(text.replace(/<[^>]+>/g, "")).toBe(`${t.total}: 6897 грн`);
    expect(rule(".visuallyHidden")).toMatch(/clip: rect\(0 0 0 0\);/);
    // «Разом» appears nowhere else in the card.
    expect(summary.split(t.total).length - 1).toBe(1);
  });

  it("«Оформити замовлення» is there: a link to /checkout, a ~68px black pill over the whole width", () => {
    const summary = summaryOf(render(cart));
    expect(summary).toMatch(
      new RegExp(`<a[^>]*href="/checkout"[^>]*>${t.checkout}</a>`),
    );
    const button = rule(".page .checkout");
    expect(button).toMatch(/width: 100%;/);
    expect(button).toMatch(/min-height: 68px;/);
    expect(button).toMatch(/border-radius: var\(--radius-pill\);/);
    expect(button).toMatch(/font-size: var\(--font-size-lg\);/);
    expect(button).toMatch(/margin-top: var\(--space-4\);/);
  });

  it("the card: a flex column with a growing stretch and a 1px line over the total", () => {
    expect(rule(".summarySpacer")).toMatch(/flex: 1 1 auto;/);
    expect(rule(".total")).toMatch(
      /border-top: var\(--border-width\) solid var\(--color-border\);/,
    );
    expect(rule(".total")).toMatch(/text-align: right;/);
    expect(rule(".total")).toMatch(/font-size: 2.25rem;/);
    expect(rule(".total", "@media (min-width: 1024px)")).toMatch(
      /font-size: 3rem;/,
    );
    expect(rule(".page .card.summary", "@media (min-width: 768px)")).toMatch(
      /padding: calc\(2 \* var\(--space-3\)\);/,
    );
  });

  it("desktop only: tall but never past the window under the bar, sticky", () => {
    const desktop = rule(".summary", "@media (min-width: 1024px)");
    expect(desktop).toMatch(/position: sticky;/);
    expect(desktop).toMatch(
      /min-height: min\(\s*760px,\s*calc\(\s*100dvh\s+-\s+var\(--header-compact-offset\)\s+-\s+var\(--space-4\)\s+-\s+var\(--space-2\)\s+-\s+var\(--icon-button-size\)\s+-\s+var\(--space-3\)\s+-\s+var\(--space-4\)\s*\)\s*\);/,
    );
    expect(rule(".page .card.summary")).not.toMatch(/min-height/);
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
    for (const selector of [".price", ".lineTotal"])
      expect(rule(selector)).not.toMatch(/font-size: \d+px/);
    // At 320px «Видалити» may still move under the quantity and the total, never mid-word.
    expect(rule(".controls")).toMatch(/flex-wrap: wrap;/);
    expect(rule(".lineTotal")).toMatch(/white-space: nowrap;/);
  });
});

describe("/cart: a line that can't be ordered now (unavailableReason)", () => {
  const blouse: CartLine = {
    ...line("v9", 1),
    name: "Блуза блакитного кольору зі шлейфом",
    brandName: "One By One",
    productUrl: "https://onebyone.example/blouse?ref=1#top",
    priceUah: 3200,
    lineTotalUah: 3200,
    available: false,
    unavailableReason: "WITHDRAWN",
  };
  const noSize: CartLine = {
    ...line("v3", 1),
    size: "L",
    available: false,
    unavailableReason: "SIZE_OUT_OF_STOCK",
  };
  const short: CartLine = {
    ...line("v4", 3),
    stock: 1,
    available: false,
    unavailableReason: "NOT_ENOUGH_QUANTITY",
  };
  /** One brand with only the withdrawn line, one with a normal and a sold-out size. */
  const mixed: Cart = {
    groups: [
      { brandName: "One By One", items: [blouse], subtotalUah: 0 },
      {
        brandName: "CHER'17",
        items: [line("v1", 1), noSize],
        subtotalUah: 2299,
      },
    ],
    totalUah: 2299,
    itemCount: 1,
    readyForCheckout: true,
  };
  /** The markup of one line (its <li>). */
  const lineOf = (html: string, name: string) =>
    new RegExp(`<li[^>]*>(?:(?!</li>).)*${name}(?:(?!</li>).)*</li>`, "s").exec(
      html,
    )?.[0] ?? "";
  /** The hook-free line with spies behind its actions. */
  const markup = (value: CartLine) => {
    const spies = {
      quantity: vi.fn<(quantity: number) => void>(),
      otherSize: vi.fn(),
      favorites: vi.fn(),
    };
    const all = elements(
      CartLineMarkup({
        line: value,
        error: null,
        confirming: false,
        onRemovePress: () => {},
        onAskRemove: () => {},
        onCancelRemove: () => {},
        onChangeQuantity: spies.quantity,
        onChooseOtherSize: spies.otherSize,
        onMoveToFavorites: spies.favorites,
      }),
    );
    const button = (text: string) =>
      all.find((e) => e.type === "button" && textOf(e) === text);
    return { all, button, spies };
  };

  it("gray, the price struck through, the reason in a pill instead of the quantity", () => {
    const item = lineOf(render(mixed), blouse.name);
    expect(item).toContain("data-unavailable-line");
    expect(item).not.toContain("_stepper_");
    expect(item).toMatch(
      /<p class="[^"]*_reasonPill_[^"]*">Знято з продажу<\/p>/,
    );
    expect(item).toMatch(
      /<p class="[^"]*_priceOut_[^"]*"><s>3200 грн<\/s><\/p>/,
    );
    expect(item).toMatch(
      /<s class="[^"]*_lineTotal_[^"]*_excluded_[^"]*">3200 грн<\/s>/,
    );
    // ✕ «Прибрати» stays.
    expect(item).toMatch(
      new RegExp(`<button[^>]*aria-label="${t.removeLabel(blouse.name)}"`),
    );
    // A withdrawn card: its brand's site may still sell it.
    expect(item).toContain(
      'href="https://onebyone.example/blouse?ref=1&amp;utm_source=fulla#top"',
    );
    expect(rule(".line[data-unavailable-line] .photo")).toMatch(
      /filter: grayscale\(1\);\s*opacity: 0.55;/,
    );
    expect(rule(".priceOut")).toMatch(/color: var\(--color-text-muted\);/);
  });

  it("a screen reader hears «Недоступно: <причина>» on the line", () => {
    const item = lineOf(render(mixed), blouse.name);
    const id = /<li[^>]*aria-describedby="([^"]+)"/.exec(item)?.[1];
    expect(id).toBe("cart-unavailable-v9");
    expect(item).toContain(`<span id="${id}"`);
    expect(item).toContain("Недоступно: Знято з продажу");
  });

  it("every reason has its words, in both languages", () => {
    const of = (reason: CartLine["unavailableReason"], patch = {}) =>
      unavailableText({ ...noSize, unavailableReason: reason, ...patch });
    expect(of("SIZE_OUT_OF_STOCK")).toBe("Розміру L немає в наявності");
    expect(of("OUT_OF_STOCK")).toBe("Немає в наявності");
    expect(of("NOT_ENOUGH_QUANTITY", { stock: 1 })).toBe(
      "Лишилось лише 1 — зменш кількість",
    );
    expect(of("WITHDRAWN")).toBe("Знято з продажу");
    expect(of("BRAND_UNAVAILABLE")).toBe(
      "Бренд тимчасово не приймає замовлення",
    );
    expect(of("COLOR_OUT_OF_STOCK")).toBe("Кольору «сірий» немає в наявності");
    expect(unavailableText(line("v1", 1))).toBeNull();
    expect(Object.keys(enCartTexts.unavailable).sort()).toEqual(
      Object.keys(t.unavailable).sort(),
    );
  });

  it("«Обрати інший розмір» for a sold-out size: opens the size window with the sizes in stock", () => {
    const { button, spies } = markup(noSize);
    expect(button(t.reduceTo(1))).toBeUndefined();
    const choose = button(t.chooseOtherSize);
    (choose!.props.onClick as () => void)();
    expect(spies.otherSize).toHaveBeenCalledTimes(1);
    // The window offers the sizes in stock only, never the line's own.
    const sizes = otherSizes(
      [
        { id: "v3", size: "L", color: "", available: false },
        { id: "s", size: "S", color: "", available: true, stock: 2 },
        { id: "m", size: "M", color: "", available: false },
        { id: "xl", size: "XL", color: "", available: true },
      ],
      "v3",
    );
    expect(sizes.map((v) => v.size)).toEqual(["S", "XL"]);
  });

  it("«Зменшити до N» when fewer are left: the quantity goes down to the stock", () => {
    const { button, spies, all } = markup(short);
    expect(button(t.chooseOtherSize)).toBeUndefined();
    (button("Зменшити до 1")!.props.onClick as () => void)();
    expect(spies.quantity).toHaveBeenCalledWith(1);
    expect(
      all.some((e) => textOf(e) === "Лишилось лише 1 — зменш кількість"),
    ).toBe(true);
  });

  it("«У вподобане» on every unavailable line moves it there", () => {
    for (const value of [blouse, noSize, short]) {
      const { button, spies } = markup(value);
      const move = button(t.moveToFavorites);
      expect(move?.props["aria-label"]).toBe(
        t.moveToFavoritesLabel(value.name),
      );
      (move!.props.onClick as () => void)();
      expect(spies.favorites).toHaveBeenCalledTimes(1);
    }
    // An available line has none of these.
    const { button } = markup(line("v1", 1));
    expect(button(t.moveToFavorites)).toBeUndefined();
  });

  it("the summary counts the available lines only; a calm note with «Показати»; checkout is on", () => {
    const html = render(mixed);
    const summary = html.slice(html.indexOf('id="cart-summary-title"'));
    expect(summary).toContain(">1 товар</h2>");
    expect(summary).toContain("<dd>2299 грн</dd>");
    expect(summary).toContain(
      "2 товари зараз недоступні й не потраплять у замовлення",
    );
    expect(summary).toMatch(
      /<button[^>]*_showUnavailable_[^>]*>Показати<\/button>/,
    );
    // Not red: the gray note, not the error style.
    expect(summary).not.toContain("_problem_");
    expect(rule(".unavailableNote")).toMatch(
      /color: var\(--color-text-muted\);/,
    );
    // One brand has an available line: one parcel, no «Кожен бренд надсилає…».
    expect(summary).not.toContain("Кожен бренд надсилає свою посилку");
    expect(summary).toMatch(
      /<a [^>]*href="\/checkout"[^>]*>Оформити замовлення<\/a>/,
    );
  });

  it("the parcels: only brands with an available line count", () => {
    const two: Cart = {
      ...mixed,
      groups: [
        ...mixed.groups,
        {
          brandName: "Gunia",
          items: [{ ...line("g1", 1), brandName: "Gunia" }],
          subtotalUah: 2299,
        },
      ],
    };
    expect(render(two)).toContain(
      "Кожен бренд надсилає свою посилку: 2 посилки",
    );
  });

  it("a brand with every line unavailable: its card muted, «Ці товари зараз недоступні»", () => {
    const html = render(mixed);
    expect(html).toMatch(
      /<section class="[^"]*" aria-label="One By One" data-unavailable="true"><h2[^>]*>One By One<\/h2><p class="[^"]*_brandOut_[^"]*">Ці товари зараз недоступні<\/p>/,
    );
    expect(html).not.toMatch(/aria-label="CHER&#x27;17" data-unavailable/);
  });

  it("nothing available: «Оформити замовлення» disabled with «Усі товари зараз недоступні»", () => {
    const none: Cart = {
      groups: [{ brandName: "One By One", items: [blouse], subtotalUah: 0 }],
      totalUah: 0,
      itemCount: 0,
      readyForCheckout: false,
    };
    const html = render(none);
    expect(html).not.toContain('href="/checkout"');
    const button = /<button[^>]*_checkout_[^>]*>/.exec(html)?.[0] ?? "";
    expect(button).toContain("disabled");
    expect(button).toContain('aria-describedby="cart-all-unavailable"');
    expect(html).toMatch(
      /<p id="cart-all-unavailable"[^>]*>Усі товари зараз недоступні<\/p>/,
    );
    expect(html).not.toContain(">Показати<");
  });
});

/** The text inside an element (its string children, deep). */
function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (!isValidElement<AnyProps>(node)) return "";
  return textOf(node.props.children);
}

/**
 * A cart with real state behind the line's callbacks: «remove» is the request (it takes the
 * line out of the cart), `asking` is the line's question. Each `view()` draws the current state.
 */
function cartLines(initial: CartLine[]) {
  let lines = initial;
  // Each line's two presses, as CartLineView keeps them (shared/twoStepConfirm.ts).
  const confirming = new Map<string, boolean>();
  const confirms = new Map<string, ReturnType<typeof createTwoStepConfirm>>();
  const confirmOf = (variantId: string) => {
    let confirm = confirms.get(variantId);
    if (confirm === undefined) {
      confirm = createTwoStepConfirm((value) =>
        confirming.set(variantId, value),
      );
      confirms.set(variantId, confirm);
    }
    return confirm;
  };
  const removeRequest = vi.fn((variantId: string) => {
    lines = lines.filter((l) => l.variantId !== variantId);
    confirms.get(variantId)?.dispose();
  });
  const quantityRequest =
    vi.fn<(variantId: string, quantity: number) => void>();

  const view = (variantId: string) => {
    const current = lines.find((l) => l.variantId === variantId);
    if (current === undefined) return null;
    const confirm = confirmOf(variantId);
    const all = elements(
      CartLineMarkup({
        line: current,
        error: null,
        confirming: confirming.get(variantId) ?? false,
        onRemovePress: () => confirm.press(() => removeRequest(variantId)),
        onAskRemove: () => confirm.ask(),
        onCancelRemove: () => confirm.cancel(),
        onChangeQuantity: (q) => quantityRequest(variantId, q),
      }),
    );
    const buttons = all.filter((e) => e.type === "button");
    const byLabel = (label: string) =>
      buttons.find((b) => b.props["aria-label"] === label);
    /** The corner button: ✕ or «Точно видалити?». */
    const corner = buttons.find(
      (b) => b.props["data-cart-remove"] === variantId,
    );
    return { all, buttons, byLabel, corner, line: current };
  };
  const press = (button: ReactElement<AnyProps> | undefined) => {
    if (button === undefined) throw new Error("no such button");
    (button.props.onClick as () => void)();
  };
  return {
    view,
    press,
    removeRequest,
    quantityRequest,
    ids: () => lines.map((l) => l.variantId),
  };
}

describe("/cart: ✕ instead of the text «Видалити»", () => {
  it("no «Видалити» text in a line; the ✕ is an icon button «Видалити з кошика: …»", () => {
    const html = render(cart);
    expect(t).not.toHaveProperty("remove");
    const lines = [
      ...html.matchAll(/<li class="[^"]*_line_[^"]*">[\s\S]*?<\/li>/g),
    ];
    expect(lines.length).toBeGreaterThan(0);
    for (const [item] of lines) {
      expect(item.replace(/<[^>]+>/g, "")).not.toContain("Видалити");
      expect(item).toMatch(
        /<button type="button" class="[^"]*_remove_[^"]*" data-cart-remove="[^"]+" aria-label="Видалити з кошика: [^"]+" aria-live="polite"><svg [^>]*stroke-width="1.5"[^>]*aria-hidden="true"[^>]*class="[^"]*_removeIcon_[^"]*"/,
      );
      expect(item).not.toMatch(/_remove_[^>]*title=/);
    }
  });

  it("the ✕ comes right after the photo in the line's content box, not in the text or the row with the sum", () => {
    const html = render(cart);
    const item = /<li class="[^"]*_line_[^"]*">[\s\S]*?<\/li>/.exec(html)![0];
    expect(item).toMatch(
      /^<li class="[^"]*_line_[^"]*"><div class="[^"]*_lineInner_[^"]*">(<button[^>]*_photoBox_[\s\S]*?<\/button>|<div class="[^"]*_photoBox_[\s\S]*?<\/div>)<button[^>]*_remove_/,
    );
    const body = item.slice(
      item.indexOf("_lineBody_"),
      item.indexOf("_controls_"),
    );
    expect(body).not.toContain("_remove_");
    const controls = item.slice(item.indexOf("_controls_"));
    expect(controls).not.toContain("_remove_");
    expect(controls).toContain("_lineTotal_");
  });

  it("CSS: the cross in the line's very top right corner, centred in its round 44×44 button", () => {
    // Placed against the line's content box, which starts at the photo's top in every line —
    // the space above a line (none on a group's first one) is outside it.
    expect(rule(".lineInner")).toMatch(/position: relative;/);
    expect(rule(".line")).not.toMatch(/position: relative;/);
    expect(rule(".line")).toMatch(/padding-top: var\(--space-2\);/);
    expect(rule(".line:first-child")).toMatch(/padding-top: 0;/);
    expect(css).not.toContain("--line-top");
    const remove = rule(".page .remove");
    // Out of the corner by half of 44 − 18: the cross itself is in the corner.
    expect(remove).toMatch(/--remove-out: calc\(\(44px - 18px\) \/ 2\);/);
    expect(remove).toMatch(
      /position: absolute;\s*top: calc\(-1 \* var\(--remove-out\)\);\s*right: calc\(-1 \* var\(--remove-out\)\);/,
    );
    // The cross in the centre of the round button (the hover / focus circle).
    expect(remove).toMatch(
      /display: flex;\s*align-items: center;\s*justify-content: center;/,
    );
    expect(remove).toMatch(/border-radius: 50%;/);
    expect(css).not.toMatch(/\.remove::(before|after)/);
    expect(rule(".page .remove:focus-visible")).toMatch(
      /background-color: var\(--color-offwhite\);/,
    );
    expect(remove).toMatch(/width: 44px;\s*height: 44px;/);
    expect(remove).toMatch(/padding: 0;/);
    expect(remove).toMatch(/border: none;/);
    expect(remove).toMatch(/background: none;/);
    expect(remove).toMatch(/color: var\(--color-text\);/);
    expect(rule(".page .remove:hover:not(:disabled)")).toMatch(
      /background-color: var\(--color-offwhite\);/,
    );
    expect(rule(".page .remove:focus-visible")).toMatch(/outline: /);
    expect(rule(".removeIcon")).toMatch(/width: 18px;\s*height: 18px;/);
    // The name keeps clear of it.
    expect(rule(".lineBody")).toMatch(/padding-right: 44px;/);
    // The same corner on every screen; no grid cell of its own any more.
    expect(css.match(/\.page \.remove \{/g)).toHaveLength(1);
    expect(css).not.toContain("grid-area: remove");
  });

  it("after the removal the focus goes to the next line's ✕, the previous one's after the last, else the title", () => {
    expect(nextRemoveTarget(["a", "b", "c"], "a")).toBe("b");
    expect(nextRemoveTarget(["a", "b", "c"], "b")).toBe("c");
    expect(nextRemoveTarget(["a", "b", "c"], "c")).toBe("b");
    expect(nextRemoveTarget(["a"], "a")).toBeNull();
    expect(nextRemoveTarget([], "a")).toBeNull();
  });
});

describe("/cart: removing a line takes two presses, like «Очистити все»", () => {
  const blouse = { ...line("v1", 1), name: "Блуза з високою стійкою" };
  const dress = { ...line("v2", 2), name: "Сукня льняна" };

  afterEach(() => {
    vi.useRealTimers();
  });

  /** What the corner says: «✕» (the icon) or its text. */
  const cornerText = (
    view: ReturnType<ReturnType<typeof cartLines>["view"]>,
  ) => {
    const corner = view?.corner;
    if (corner === undefined) return null;
    return corner.props["data-confirming"] === true ? textOf(corner) : "✕";
  };

  it("✕ → «Точно видалити?» → again: the line is gone", () => {
    const cart = cartLines([blouse, dress]);
    expect(cornerText(cart.view("v1"))).toBe("✕");
    cart.press(cart.view("v1")?.corner);
    expect(cart.removeRequest).not.toHaveBeenCalled();
    expect(cornerText(cart.view("v1"))).toBe("Точно видалити?");
    // Read out by a screen reader; the name is its text now (no aria-label over it).
    expect(cart.view("v1")?.corner?.props["aria-live"]).toBe("polite");
    expect(cart.view("v1")?.corner?.props["aria-label"]).toBeUndefined();

    cart.press(cart.view("v1")?.corner);
    expect(cart.removeRequest).toHaveBeenCalledExactlyOnceWith("v1");
    expect(cart.view("v1")).toBeNull();
    expect(cart.ids()).toEqual(["v2"]);
  });

  it("✕ → 4 s without a second press: the ✕ again, the line stays", () => {
    vi.useFakeTimers();
    const cart = cartLines([blouse, dress]);
    cart.press(cart.view("v1")?.corner);
    vi.advanceTimersByTime(CLEAR_CONFIRM_MS - 1);
    expect(cornerText(cart.view("v1"))).toBe("Точно видалити?");
    vi.advanceTimersByTime(1);
    expect(cornerText(cart.view("v1"))).toBe("✕");
    expect(cart.view("v1")?.corner?.props["aria-label"]).toBe(
      t.removeLabel(blouse.name),
    );
    expect(cart.removeRequest).not.toHaveBeenCalled();
    expect(cart.ids()).toEqual(["v1", "v2"]);
    // The next press asks again, it does not remove.
    cart.press(cart.view("v1")?.corner);
    expect(cart.removeRequest).not.toHaveBeenCalled();
  });

  it("«−» at quantity 1: «Точно видалити?» in this line's corner; the press on it removes", () => {
    const cart = cartLines([blouse, dress]);
    cart.press(cart.view("v1")?.byLabel(t.removeFromCart));
    expect(cart.removeRequest).not.toHaveBeenCalled();
    expect(cart.quantityRequest).not.toHaveBeenCalled();
    expect(cornerText(cart.view("v1"))).toBe("Точно видалити?");
    expect(cornerText(cart.view("v2"))).toBe("✕");
    // «−» again only asks again: never a removal without «Точно видалити?».
    cart.press(cart.view("v1")?.byLabel(t.removeFromCart));
    expect(cart.removeRequest).not.toHaveBeenCalled();
    cart.press(cart.view("v1")?.corner);
    expect(cart.removeRequest).toHaveBeenCalledExactlyOnceWith("v1");
  });

  it("Esc on «Точно видалити?» brings the ✕ back at once; another key does nothing", () => {
    const cart = cartLines([blouse]);
    cart.press(cart.view("v1")?.corner);
    const onKeyDown = cart.view("v1")?.corner?.props.onKeyDown as (e: {
      key: string;
      preventDefault: () => void;
      stopPropagation: () => void;
    }) => void;
    const other = {
      key: "a",
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    };
    onKeyDown(other);
    expect(cornerText(cart.view("v1"))).toBe("Точно видалити?");
    expect(other.preventDefault).not.toHaveBeenCalled();

    const esc = {
      key: "Escape",
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    };
    onKeyDown(esc);
    expect(esc.preventDefault).toHaveBeenCalledOnce();
    expect(cornerText(cart.view("v1"))).toBe("✕");
    expect(cart.removeRequest).not.toHaveBeenCalled();
  });

  it("«−» from 2 to 1 and «+» change the quantity without asking", () => {
    const cart = cartLines([dress]);
    cart.press(cart.view("v2")?.byLabel(t.decrease));
    cart.press(cart.view("v2")?.byLabel(t.increase));
    expect(cart.quantityRequest.mock.calls).toEqual([
      ["v2", 1],
      ["v2", 3],
    ]);
    expect(cornerText(cart.view("v2"))).toBe("✕");
    expect(cart.removeRequest).not.toHaveBeenCalled();
  });

  it("no button is ever disabled by a request: only «+» at the known stock", () => {
    const cart = cartLines([{ ...blouse, quantity: 2, stock: 2 }]);
    cart.press(cart.view("v1")?.corner);
    const buttons = cart.view("v1")?.buttons ?? [];
    // The corner, «−», «+».
    expect(buttons.length).toBe(3);
    const disabled = buttons
      .filter((b) => b.props.disabled === true)
      .map((b) => b.props["aria-label"]);
    expect(disabled).toEqual([t.increase]);
  });

  it("no separate question box any more; the texts", () => {
    const html = renderToString(
      <CartLineMarkup
        line={blouse}
        error={null}
        confirming
        onRemovePress={() => {}}
        onAskRemove={() => {}}
        onCancelRemove={() => {}}
        onChangeQuantity={() => {}}
      />,
    );
    expect(html).not.toContain("alertdialog");
    expect(html).not.toContain("_confirm");
    expect(html).toMatch(
      /<button type="button" class="[^"]*_remove_[^"]*" data-cart-remove="v1" data-confirming="true" aria-live="polite">Точно видалити\?<\/button>/,
    );
    expect(t.removeConfirm).toBe("Точно видалити?");
    for (const gone of [
      "removeConfirmQuestion",
      "removeConfirmYes",
      "removeConfirmCancel",
      "remove",
    ])
      expect(t).not.toHaveProperty(gone);
  });

  it("«Точно видалити?» looks like «Точно очистити?»: 14px uppercase body font in its red", () => {
    const confirmingRule = rule(
      ".page .remove[data-confirming],\n.page .remove[data-confirming]:hover:not(:disabled)",
    );
    expect(confirmingRule).toMatch(/color: var\(--color-clear-all-confirm\);/);
    expect(confirmingRule).toMatch(/font-family: var\(--font-body\);/);
    expect(confirmingRule).toMatch(/font-size: 14px;/);
    expect(confirmingRule).toMatch(/letter-spacing: 0.06em;/);
    expect(confirmingRule).toMatch(/text-transform: uppercase;/);
    // Over the end of the name for its 4 s, on the card's white (the name never reflows).
    expect(confirmingRule).toMatch(/width: max-content;/);
    // Right-aligned at the end of the line between the products.
    expect(confirmingRule).toMatch(/right: 0;/);
    expect(confirmingRule).toMatch(/justify-content: flex-end;/);
    expect(confirmingRule).toMatch(/background-color: var\(--color-surface\);/);
  });

  it("never window.confirm", () => {
    const source = readFileSync("src/features/cart/CartPage.tsx", "utf8");
    expect(source).not.toMatch(/window\.confirm|\bconfirm\(/);
  });
});

describe("/cart: «−» / «+» change the number at once", () => {
  it("the page drawn right after the click shows the new quantity (aria-live) and sums", () => {
    const client = new QueryClient();
    client.setQueryData(cartQueryKey, cart);
    // A server that never answers: the page must not wait for it.
    const never = () => new Promise<Cart>(() => {});
    const sync = createCartSync(client, { setQuantity: never, remove: never });

    sync.setQuantity("v2", 1);
    const html = renderToString(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <CartView cart={client.getQueryData<Cart>(cartQueryKey)!} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const counts = [
      ...html.matchAll(/<output[^>]*aria-live="polite"[^>]*>(\d+)<\/output>/g),
    ].map((m) => m[1]);
    expect(counts).toEqual(["1", "1"]);
    expect(html).toContain(`${2299 * 2} грн`);
    expect(html).toContain(t.itemsCount(2));
    // Nothing is disabled while the request is on its way.
    expect(html).not.toMatch(/<button[^>]*_step_[^>]*disabled/);
  });
});

describe("/cart: a brand group", () => {
  it("its head is only the brand name: no «Разом у бренду», no extra wrapper; the cart total stays", () => {
    const html = render(cart);
    expect(html).not.toContain("Разом у бренду");
    expect(t).not.toHaveProperty("brandSubtotal");
    // The name is the section's first child, as before, right above the lines.
    expect(html).toMatch(
      /<section[^>]*aria-label="CHER&#x27;17"[^>]*><h2[^>]*>CHER&#x27;17<\/h2><ul/,
    );
    expect(html).not.toContain("_panelHead_");
    // The cart's own total (6897 грн) is still in the summary.
    const summary = html.slice(html.indexOf("<aside"));
    expect(summary).toMatch(/6897(<!-- -->)? грн/);
  });
});
