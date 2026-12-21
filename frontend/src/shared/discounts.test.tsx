import { existsSync, readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Cart, FeedCard, Quote } from "../api/types";
import { BonusesView, bonusEntryAmount } from "../features/info/Bonuses";
import { OrderSummary } from "../features/checkout/CheckoutPage";
import { SavedProductsView } from "./SavedProducts/SavedProducts";
import { initialSavedProductsState } from "./SavedProducts/savedProductsState";
import { discountTexts as enDiscountTexts } from "./messages.en";
import {
  formatCountdown,
  LuckyBannerView,
  luckyOfferFor,
} from "../features/feed/LuckyBanner";
import {
  apiQuery,
  canSearch,
  chosenSearchSortOf,
  isSaleOnly,
  salesParams,
  withSale,
} from "../features/search/searchParams";
import { BonusToggle, DiscountLines, PromoField } from "./cart/Discounts";
import { discountTexts as t, messages } from "./messages";
import {
  createDropsSeenStore,
  guestPriceDrops,
  hasUnseenDrops,
  serverPriceDrops,
} from "./priceDrops";
import { OpenProductCard, ProductCard } from "./ProductCard/ProductCard";
import { SEARCH_SORTS, SORTS } from "./productSort";
import { formatSaleEnd, saleOf } from "./sale";
import { SalePrice } from "./SalePrice/SalePrice";
import { SortSelect } from "./SortSelect/SortSelect";
import { memoryStorage } from "./testStorage";
import { cardFormSchema, type CardFormValues } from "./validation";

// «Знижки й акції»: the sale on the ONE card, /sales, «Подешевшало», «Щасливий свайп», the
// checkout breakdown and the bonuses.

const NOW = Date.parse("2026-12-11T10:00:00Z");

const plain: FeedCard = {
  id: "p1",
  name: "Сукня льняна",
  brandName: "Бренд А",
  priceUah: 1800,
  photoUrl: "https://cdn.example/a.jpg",
  productUrl: "https://brand-a.example/dress",
};
const onSale: FeedCard = {
  ...plain,
  oldPriceUah: 2400,
  discountPercent: 25,
  // 00:00 of 16 December in Kyiv (UTC+2): the sale lasts through the 15th.
  saleEndsAt: "2026-12-15T22:00:00Z",
};

describe("the sale of a card (shared/sale.ts)", () => {
  it("shows the percent, the old price and the Kyiv day in the genitive", () => {
    expect(saleOf(onSale, NOW)).toEqual({
      oldPriceUah: 2400,
      percent: 25,
      endsOn: "15 грудня",
    });
    // The last second of the day reads the same.
    expect(formatSaleEnd("2026-12-15T21:59:59Z")).toBe("15 грудня");
    expect(formatSaleEnd("2027-01-01T22:00:00Z")).toBe("1 січня");
    expect(t.monthsGenitive).toHaveLength(12);
  });

  it("no sale: no fields, an old price not above the price, or an ended sale", () => {
    expect(saleOf(plain, NOW)).toBeNull();
    expect(saleOf({ ...onSale, oldPriceUah: 1800 }, NOW)).toBeNull();
    expect(
      saleOf({ ...onSale, saleEndsAt: "2026-12-10T22:00:00Z" }, NOW),
    ).toBeNull();
  });

  it("no end date: no «Акція до»; a missing percent is computed", () => {
    expect(
      saleOf({ ...plain, oldPriceUah: 2400, discountPercent: undefined }, NOW),
    ).toEqual({ oldPriceUah: 2400, percent: 25, endsOn: null });
  });
});

describe("the sale on the ONE card", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it("the tile: «−25%» on the photo, the new price red, the old one struck through, «Акція до 15 грудня»", () => {
    const html = renderToString(<ProductCard card={onSale} layout="tile" />);
    expect(html).toContain("data-sale-badge");
    expect(html).toContain(">−25%</span>");
    // React separates the text parts with <!-- -->.
    const text = html.replace(/<!-- -->/g, "");
    expect(text).toMatch(
      /_newPrice[^"]*"><span[^>]*>Ціна зі знижкою: <\/span>1800 грн/,
    );
    expect(text).toMatch(
      /<s class="[^"]*_oldPrice[^"]*"><span[^>]*>Стара ціна: <\/span>2400 грн<\/s>/,
    );
    expect(html).toContain("Акція до 15 грудня");
    expect(html).toContain("Знижка 25%");
  });

  it("the open card shows the same on its front and back", () => {
    const html = renderToString(<OpenProductCard card={onSale} />);
    expect(html.match(/data-sale=""/g)?.length).toBe(2);
    expect(html.match(/Акція до 15 грудня/g)?.length).toBe(2);
    expect(html.match(/data-sale-badge/g)?.length).toBe(1);
  });

  it("no sale or an ended one: the plain price, no badge", () => {
    for (const card of [
      plain,
      { ...onSale, saleEndsAt: "2026-12-10T22:00:00Z" },
    ]) {
      const html = renderToString(<ProductCard card={card} layout="tile" />);
      expect(html).not.toContain("data-sale");
      expect(html).toContain(">1800 грн</p>");
      expect(html).not.toContain("Акція до");
    }
  });

  it("a sale without an end date: the prices, no «Акція до»", () => {
    const html = renderToString(
      <SalePrice card={{ ...onSale, saleEndsAt: undefined }} />,
    );
    expect(html).toContain("2400 грн");
    expect(html).not.toContain("Акція до");
  });

  it("the sale colour is a token", () => {
    const tokens = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokens).toContain("--color-sale: #a3242c;");
    const css = readFileSync(
      "src/shared/SalePrice/SalePrice.module.css",
      "utf8",
    );
    expect(css).toContain("var(--color-sale)");
    expect(css).toContain("line-through");
  });
});

describe("/search «Зі знижкою», «Найбільша знижка» and /sales", () => {
  it("?sale=1 goes to the API with the other filters; sort=discount is kept", () => {
    const params = new URLSearchParams("q=сукня&sale=1&sort=discount");
    const query = apiQuery(params, 1, 36, 7);
    expect(query.get("sale")).toBe("1");
    expect(query.get("sort")).toBe("discount");
    expect(chosenSearchSortOf(params)).toBe("discount");
    expect(isSaleOnly(withSale(new URLSearchParams("q=a"), true))).toBe(true);
    expect(withSale(params, false).has("sale")).toBe(false);
  });

  it("/sales = ?sale=1&sort=discount, a chosen sort wins; no query needed", () => {
    const sales = salesParams(new URLSearchParams("brand=gunia"));
    expect(sales.get("sale")).toBe("1");
    expect(sales.get("sort")).toBe("discount");
    expect(sales.get("brand")).toBe("gunia");
    expect(salesParams(new URLSearchParams("sort=price_asc")).get("sort")).toBe(
      "price_asc",
    );
    expect(canSearch(sales)).toBe(true);
    expect(canSearch(new URLSearchParams("q=a"))).toBe(false);
    const routes = readFileSync("src/routes.tsx", "utf8");
    expect(routes).toContain(
      '{ path: "/sales", element: <SearchPage sales /> }',
    );
  });

  it("«Найбільша знижка» only in the search's list, never the catalogue's", () => {
    expect(SORTS).not.toContain("discount");
    expect(SEARCH_SORTS).toContain("discount");
    const search = renderToString(
      <SortSelect
        value="discount"
        sorts={SEARCH_SORTS}
        onChange={() => undefined}
      />,
    );
    expect(search).toMatch(
      /<option value="discount" selected="">Найбільша знижка<\/option>/,
    );
    const catalogue = renderToString(
      <SortSelect value={null} onChange={() => undefined} />,
    );
    expect(catalogue).not.toContain("Найбільша знижка");
  });
});

describe("«Вподобане подешевшало»", () => {
  it("a guest: the price at the like minus the feed's current price", () => {
    const drops = guestPriceDrops(
      [
        { id: "a", priceUah: 2000 },
        { id: "b", priceUah: 1000 },
        { id: "c", priceUah: 500 },
      ],
      [
        { id: "a", priceUah: 1700 },
        { id: "b", priceUah: 1200 },
      ],
    );
    expect([...drops]).toEqual([["a", { dropUah: 300, priceUah: 1700 }]]);
    expect(guestPriceDrops([{ id: "a", priceUah: 2000 }], undefined).size).toBe(
      0,
    );
  });

  it("a buyer: the server's list, only products still liked", () => {
    const drops = serverPriceDrops(
      {
        items: [
          {
            productId: "a",
            priceAtLikeUah: 2000,
            priceUah: 1500,
            dropUah: 500,
          },
          { productId: "x", priceAtLikeUah: 900, priceUah: 800, dropUah: 100 },
        ],
      },
      new Set(["a"]),
    );
    expect([...drops]).toEqual([["a", { dropUah: 500, priceUah: 1500 }]]);
  });

  /** «Вподобане» with two products: «a» got 100 грн cheaper since the like, «b» did not. */
  function favorites(drop?: { priceUah: number; wasUah: number }) {
    const item = (id: string, priceUah: number) => ({
      id,
      name: `Товар ${id}`,
      brandName: "Lileya",
      priceUah,
      photoUrl: "https://img.example/x.jpg",
      productUrl: "https://brand.example/x",
    });
    return renderToString(
      <MemoryRouter>
        <SavedProductsView
          titleId="favorites-title"
          title="Вподобане"
          items={[item("a", 999), item("b", 1500)]}
          emptyText="—"
          emptyLinks={[]}
          listLabel="Вподобані товари"
          removeLabel="Прибрати з вподобаного"
          onRemove={() => {}}
          onClearAll={() => {}}
          priceDropOf={(it) => (it.id === "a" ? drop : undefined)}
          state={initialSavedProductsState}
          dispatch={() => {}}
          reduceMotion
          requestFocus={() => {}}
        />
      </MemoryRouter>,
    ).replace(/<!-- -->/g, "");
  }

  it("«Вподобане»: no «Подешевшало: N» banner and no «Подешевшало на …» under a tile", () => {
    const html = favorites({ priceUah: 899, wasUah: 999 });
    expect(html).not.toContain("Подешевшало");
    expect(html).not.toContain("data-price-drop-toggle");
    expect(html).not.toContain("aria-pressed");
    // Both products stay in the grid (no filter).
    expect(html.match(/data-open-product=/g)?.length).toBe(2);
    expect(existsSync("src/features/favorites/PriceDrops.tsx")).toBe(false);
    for (const texts of [t, enDiscountTexts]) {
      expect(texts).not.toHaveProperty("droppedBy");
      expect(texts).not.toHaveProperty("droppedCount");
      expect(texts).not.toHaveProperty("droppedFilterLabel");
    }
  });

  it("«Вподобане»: a cheaper product shows the new price red and big, the old one small, grey, struck through and read out", () => {
    const html = favorites({ priceUah: 899, wasUah: 999 });
    expect(html.match(/data-price-drop=""/g)?.length).toBe(1);
    expect(html).toMatch(
      /_newPrice[^"]*"><span class="[^"]*_visuallyHidden[^"]*">Нова ціна <\/span>899 грн<\/span><s class="[^"]*_oldPrice[^"]*"><span class="[^"]*_visuallyHidden[^"]*">, була <\/span>999 грн<\/s>/,
    );
    const css = readFileSync(
      "src/shared/SalePrice/SalePrice.module.css",
      "utf8",
    );
    expect(css).toMatch(/\.newPrice \{\s*color: var\(--color-sale\);/);
    expect(css).toMatch(
      /\.oldPrice \{\s*color: var\(--color-text-muted\);\s*font-size: 0\.6em;[^}]*text-decoration: line-through;/,
    );
    expect(enDiscountTexts.droppedNewLabel).toBe("New price");
    expect(enDiscountTexts.droppedWasLabel).toBe(", was");
  });

  it("«Вподобане»: the price the same or higher — one plain price", () => {
    for (const drop of [undefined, { priceUah: 999, wasUah: 999 }]) {
      const html = favorites(drop);
      expect(html).not.toContain("data-price-drop");
      expect(html).not.toContain("<s ");
      expect(html).toContain(">999 грн</p>");
    }
    const higher = renderToString(
      <SalePrice card={{ priceUah: 1200 }} wasUah={999} />,
    );
    expect(higher).toBe("<p>1200 грн</p>");
  });

  it("a brand's sale with a higher old price wins over the price of the like", () => {
    const html = renderToString(
      <SalePrice
        card={{ priceUah: 1800, oldPriceUah: 2400, discountPercent: 25 }}
        wasUah={2000}
      />,
    );
    expect(html).toContain("data-sale");
    expect(html).not.toContain("data-price-drop");
    expect(html).toContain("2400 грн");
  });

  it("the header's dot: until the drop is seen; a further drop is new again", () => {
    const storage = memoryStorage();
    const seen = createDropsSeenStore(() => storage);
    const drops = new Map([["a", { dropUah: 300, priceUah: 1700 }]]);
    expect(hasUnseenDrops(drops, seen.read())).toBe(true);
    seen.markSeen(drops);
    expect(
      hasUnseenDrops(drops, createDropsSeenStore(() => storage).read()),
    ).toBe(false);
    const further = new Map([["a", { dropUah: 500, priceUah: 1500 }]]);
    expect(hasUnseenDrops(further, seen.read())).toBe(true);
    const header = readFileSync("src/shared/BuyerHeader.tsx", "utf8");
    expect(header).toContain('usePriceDropDot(pathname === "/favorites")');
  });
});

describe("«Щасливий свайп»", () => {
  it("the countdown ГГ:ХХ:СС", () => {
    expect(formatCountdown(0)).toBe("00:00:00");
    expect(formatCountdown(-5000)).toBe("00:00:00");
    expect(formatCountdown(59_999)).toBe("00:00:59");
    expect(formatCountdown(10 * 60_000)).toBe("00:10:00");
    expect(formatCountdown(3 * 3600_000 + 2 * 60_000 + 1000)).toBe("03:02:01");
  });

  it("only over the card it is for, only until it ends", () => {
    const offer = {
      productId: "p1",
      percent: 10,
      expiresAt: "2026-12-11T10:10:00Z",
    };
    expect(luckyOfferFor(offer, "p1", NOW)).toBe(offer);
    expect(luckyOfferFor(offer, "p2", NOW)).toBeNull();
    expect(luckyOfferFor(offer, "p1", NOW + 11 * 60_000)).toBeNull();
    expect(luckyOfferFor(null, "p1", NOW)).toBeNull();
  });

  it("the banner: the text and the timer", () => {
    const html = renderToString(
      <LuckyBannerView percent={10} remainingMs={9 * 60_000 + 59_000} />,
    );
    expect(html).toContain("🍀 Щасливий свайп! Ще −10% лише для тебе");
    expect(html).toContain("00:09:59");
    expect(html).toContain('role="status"');
  });

  it("the feed asks only for a buyer, and the banner sits outside the shared card", () => {
    const feed = readFileSync("src/features/feed/FeedPage.tsx", "utf8");
    // ADR-0033: and only while FULLA's own discounts are on (no request, no banner otherwise).
    expect(feed).toMatch(
      /useLuckySwipe\(\s*isBuyer && platformDiscounts,?\s*\)/,
    );
    expect(feed).toContain("!collectionShown && platformDiscounts && (");
    expect(feed).toContain(
      "if (isBuyer && next !== undefined) askLucky(next.id)",
    );
    const card = readFileSync("src/shared/ProductCard/ProductCard.tsx", "utf8");
    expect(card).not.toContain("Lucky");
  });
});

describe("the checkout breakdown", () => {
  const quote: Quote = {
    itemsUah: 4000,
    saleSavingsUah: 600,
    discounts: [
      { kind: "LUCKY", amountUah: 180, percent: 10 },
      { kind: "PROMO", amountUah: 382, percent: 10, code: "FULLA10" },
      { kind: "PLUS", amountUah: 171, percent: 5 },
      { kind: "BONUS", amountUah: 100 },
    ],
    totalUah: 3167,
    promoCode: "FULLA10",
    bonuses: { balanceUah: 120, maxUah: 100 },
  };

  it("the items, then each discount as its own green line, in order", () => {
    const html = renderToString(<DiscountLines quote={quote} />);
    const order = [
      "Товари",
      "Щасливий свайп −10%",
      "Промокод FULLA10 −10%",
      "FULLA+ −5%",
      "Бонуси",
    ].map((text) => html.indexOf(text));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html.match(/data-discount="/g)).toHaveLength(4);
    expect(html).toContain("−180 грн");
    expect(html).toContain("−100 грн");
    const css = readFileSync("src/shared/cart/Discounts.module.css", "utf8");
    expect(css).toMatch(/\.discount \{[^}]*var\(--color-discount\)/);
  });

  it("the cart shows only «Щасливий свайп»", () => {
    const html = renderToString(
      <DiscountLines quote={quote} only={["LUCKY"]} showItems={false} />,
    );
    expect(html).toContain("Щасливий свайп −10%");
    expect(html).not.toContain("Промокод");
  });

  it("the summary's total is the quote's", () => {
    const cart: Cart = {
      groups: [],
      totalUah: 4000,
      itemCount: 2,
      readyForCheckout: true,
    };
    const html = renderToString(
      <OrderSummary
        cart={cart}
        totalUah={quote.totalUah}
        discounts={<DiscountLines quote={quote} />}
      />,
    );
    expect(html).toContain("3167 грн");
    expect(html).toContain("Промокод FULLA10 −10%");
  });

  it("«Промокод» + «Застосувати», the applied code as a chip with «×», a refused one's text", () => {
    const field = renderToString(
      <PromoField
        value="fulla"
        onChange={() => undefined}
        applied={null}
        onApply={() => undefined}
        onRemove={() => undefined}
        error="PROMO_NOT_FOUND"
      />,
    );
    expect(field).toContain(">Промокод</label>");
    expect(field).toContain(">Застосувати</button>");
    expect(field).toContain("Такого промокоду немає");
    const chip = renderToString(
      <PromoField
        value=""
        onChange={() => undefined}
        applied="FULLA10"
        onApply={() => undefined}
        onRemove={() => undefined}
        error={null}
      />,
    );
    expect(chip).toContain("FULLA10");
    expect(chip).toContain('aria-label="Прибрати промокод FULLA10"');
    expect(chip).toContain(">×</button>");
  });

  it("«Списати бонуси (доступно N грн)» only with a balance; N is the server's max", () => {
    expect(
      renderToString(
        <BonusToggle
          bonuses={quote.bonuses}
          on={false}
          onToggle={() => undefined}
        />,
      ),
    ).toContain("Списати бонуси (доступно 100 грн)");
    expect(
      renderToString(
        <BonusToggle
          bonuses={{ balanceUah: 0, maxUah: 0 }}
          on={false}
          onToggle={() => undefined}
        />,
      ),
    ).toBe("");
    expect(
      renderToString(
        <BonusToggle
          bonuses={undefined}
          on={false}
          onToggle={() => undefined}
        />,
      ),
    ).toBe("");
  });

  it("the promo codes have their Ukrainian texts", () => {
    expect(messages.PROMO_NOT_FOUND).toBe("Такого промокоду немає");
    expect(messages.PROMO_EXPIRED).toBe("Термін дії промокоду минув");
    expect(messages.PROMO_MIN_ORDER).toBe(
      "Сума замовлення замала для цього промокоду",
    );
    expect(messages.PROMO_ALREADY_USED).toBe(
      "Промокод діє лише на перше замовлення",
    );
    expect(messages.CARD_INVALID_OLD_PRICE).toBe(
      "Стара ціна має бути більшою за нову",
    );
  });
});

describe("bonuses (/info/bonuses)", () => {
  it("a buyer: the balance and the history with reasons, orders and dates", () => {
    const html = renderToString(
      <MemoryRouter>
        <BonusesView
          state={{
            kind: "buyer",
            account: {
              balanceUah: 156,
              history: [
                {
                  amountUah: 36,
                  reason: "CASHBACK",
                  orderNumber: "1042",
                  createdAt: "2026-12-10T10:00:00Z",
                },
                {
                  amountUah: -120,
                  reason: "SPENT",
                  orderNumber: "1050",
                  createdAt: "2026-12-11T10:00:00Z",
                },
              ],
            },
          }}
        />
      </MemoryRouter>,
    );
    expect(html).toContain("156 ₴");
    expect(html).toContain("Кешбек · Замовлення № 1042 · 10.12.2026");
    expect(html).toContain("Оплата замовлення · Замовлення № 1050");
    expect(html).toContain("+36 ₴");
    expect(html).toContain("−120 ₴");
    expect(
      bonusEntryAmount({ amountUah: 50, reason: "REFUND", createdAt: "" }),
    ).toBe("+50 ₴");
  });

  it("a guest: the rules and «Увійти»", () => {
    const html = renderToString(
      <MemoryRouter>
        <BonusesView state={{ kind: "guest" }} />
      </MemoryRouter>,
    );
    expect(html).toContain("3%");
    expect(html).toContain("30%");
    expect(html).toContain('href="/login"');
  });
});

describe("the brand's card form: «Стара ціна» and «Акція до»", () => {
  const form: CardFormValues = {
    name: "Сукня",
    category: "dresses",
    gender: "WOMEN",
    priceUah: "2000",
    photo: { file: null, url: "https://cdn.example/a.jpg" },
    productUrl: "https://brand.example/a",
  };
  const errorsOf = (values: CardFormValues) => {
    const result = cardFormSchema.safeParse(values);
    return result.success
      ? {}
      : Object.fromEntries(
          result.error.issues.map((i) => [String(i.path[0]), i.message]),
        );
  };

  it("the backend's examples", () => {
    expect(errorsOf({ ...form, oldPriceUah: "2400" })).toEqual({});
    expect(errorsOf({ ...form, oldPriceUah: "", saleEndsOn: "" })).toEqual({});
    expect(
      errorsOf({ ...form, oldPriceUah: "2400", saleEndsOn: "2026-12-31" }),
    ).toEqual({});
    expect(errorsOf({ ...form, oldPriceUah: "2000" })).toEqual({
      oldPriceUah: "CARD_INVALID_OLD_PRICE",
    });
    expect(errorsOf({ ...form, saleEndsOn: "2026-12-31" })).toEqual({
      oldPriceUah: "CARD_INVALID_OLD_PRICE",
    });
    expect(
      errorsOf({ ...form, oldPriceUah: "2400", saleEndsOn: "2026-02-30" }),
    ).toEqual({ saleEndsOn: "CARD_INVALID_OLD_PRICE" });
  });
});
