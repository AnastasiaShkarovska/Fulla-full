import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api/client";
import type { StylePreferences } from "../../api/types";
import { brandKey } from "../../features/catalog/catalog";
import {
  StyleAccountBlock,
  StyleAccountView,
  brandsSummary,
  chosenSizes,
} from "../../features/account/StyleAccountBlock";
import { StylePage } from "../../features/account/StylePage";
import { styleTexts } from "../messages";
import type { KeyValueStorage } from "../storage";
import {
  choiceCount,
  createStyleStore,
  EMPTY_STYLE,
  isPersonalOn,
  parseStored,
  parseStyle,
  STYLE_STORAGE_KEY,
  toRequest,
  withColorChoice,
} from "./stylePreferences";
import {
  DIVERSE_EVERY,
  hasBuyerSize,
  personalOrder,
  styleMatch,
  type RankableCard,
} from "./styleRanking";
import { saveStyle, syncStyle, type StyleServer } from "./styleSync";

function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

function newStore() {
  const storage = memoryStorage();
  return createStyleStore(() => storage);
}

function prefs(patch: Partial<StylePreferences>): StylePreferences {
  return { ...EMPTY_STYLE, ...patch };
}

let nextId = 0;
function card(patch: Partial<RankableCard>): RankableCard {
  nextId += 1;
  return {
    id: `c${nextId}`,
    name: "Річ",
    brandName: "Інший",
    priceUah: 1500,
    ...patch,
  };
}

/* ---------- preferences: shape, validation of stored values ---------- */

describe("style preferences", () => {
  it("drops unknown values, duplicates and a colour both liked and disliked", () => {
    const parsed = parseStyle({
      brands: ["mint", "mint", 7],
      colors: ["black", "rainbow", "black"],
      dislikedColors: ["black", "orange"],
      styles: ["casual", "punk"],
      topSizes: ["M", "XXL"],
      bottomSizes: ["28", "40"],
      categories: ["dresses", "other", "hats"],
      fits: ["oversized", "baggy"],
      occasions: ["office", "gym"],
      budgetMinUah: 3000,
      budgetMaxUah: 1000,
      personalFeed: "yes",
    });
    expect(parsed).toEqual({
      ...EMPTY_STYLE,
      brands: ["mint"],
      colors: ["black"],
      dislikedColors: ["orange"],
      styles: ["casual"],
      topSizes: ["M"],
      bottomSizes: ["28"],
      categories: ["dresses"],
      fits: ["oversized"],
      occasions: ["office"],
      // The two ends were swapped, not lost.
      budgetMinUah: 1000,
      budgetMaxUah: 3000,
      personalFeed: true,
    });
    expect(parseStyle(null)).toEqual(EMPTY_STYLE);
    expect(parseStyle("x")).toEqual(EMPTY_STYLE);
  });

  it("a colour moves between «Люблю» and «Не люблю», never in both", () => {
    const liked = withColorChoice(EMPTY_STYLE, "red", "colors");
    expect(liked.colors).toEqual(["red"]);
    const disliked = withColorChoice(liked, "red", "dislikedColors");
    expect(disliked.colors).toEqual([]);
    expect(disliked.dislikedColors).toEqual(["red"]);
    expect(
      withColorChoice(disliked, "red", "dislikedColors").dislikedColors,
    ).toEqual([]);
  });

  it("counts the choices; the switch alone is not a choice", () => {
    expect(choiceCount(EMPTY_STYLE)).toBe(0);
    expect(isPersonalOn(EMPTY_STYLE)).toBe(false);
    const some = prefs({ colors: ["red"], budgetMaxUah: 2000 });
    expect(choiceCount(some)).toBe(2);
    expect(isPersonalOn(some)).toBe(true);
    expect(isPersonalOn({ ...some, personalFeed: false })).toBe(false);
  });

  it("the request has everything but updatedAt", () => {
    expect(toRequest({ ...EMPTY_STYLE, updatedAt: "x" })).not.toHaveProperty(
      "updatedAt",
    );
  });
});

/* ---------- localStorage ---------- */

describe("the copy in this browser", () => {
  it("keeps a guest's choice under one versioned key, marked unsent", () => {
    const storage = memoryStorage();
    const store = createStyleStore(() => storage);
    store.change(
      prefs({ styles: ["minimal"] }),
      new Date("2026-12-10T10:00:00Z"),
    );
    const raw = storage.data.get(STYLE_STORAGE_KEY) ?? "";
    expect(JSON.parse(raw)).toMatchObject({ version: 1, unsent: true });
    // A new store (a reload) reads the same.
    const again = createStyleStore(() => storage).read();
    expect(again.prefs.styles).toEqual(["minimal"]);
    expect(again.unsent).toBe(true);
    expect(again.changedAt).toBe("2026-12-10T10:00:00.000Z");
  });

  it("broken or old data is nothing chosen", () => {
    expect(parseStored("{").prefs).toEqual(EMPTY_STYLE);
    expect(
      parseStored(JSON.stringify({ version: 0, prefs: { colors: ["red"] } }))
        .prefs,
    ).toEqual(EMPTY_STYLE);
  });

  it("logout forgets it", () => {
    const storage = memoryStorage();
    const store = createStyleStore(() => storage);
    store.change(prefs({ colors: ["red"] }));
    store.clear();
    expect(storage.data.has(STYLE_STORAGE_KEY)).toBe(false);
    expect(store.read().prefs).toEqual(EMPTY_STYLE);
  });

  it("works for the page view when storage is blocked", () => {
    const store = createStyleStore(() => undefined);
    store.change(prefs({ colors: ["red"] }));
    expect(store.read().prefs.colors).toEqual(["red"]);
  });
});

/* ---------- localStorage → account ---------- */

function fakeServer(saved: StylePreferences): StyleServer & {
  put: ReturnType<typeof vi.fn>;
} {
  let current = saved;
  return {
    get: vi.fn(async () => current),
    put: vi.fn(async (body) => {
      current = { ...body, updatedAt: "2026-12-10T12:00:00Z" };
      return current;
    }),
  };
}

describe("guest → account", () => {
  it("after login a guest's choices are sent to an account that has none", async () => {
    const store = newStore();
    store.change(prefs({ brands: ["mint"], colors: ["black"] }));
    const server = fakeServer(EMPTY_STYLE);
    await syncStyle(store, server);
    expect(server.put).toHaveBeenCalledWith(
      toRequest(prefs({ brands: ["mint"], colors: ["black"] })),
    );
    expect(store.read().unsent).toBe(false);
    expect(store.read().prefs.updatedAt).toBe("2026-12-10T12:00:00Z");
  });

  it("the account's newer preferences win over an older guest choice", async () => {
    const store = newStore();
    store.change(prefs({ colors: ["red"] }), new Date("2026-12-01T10:00:00Z"));
    const server = fakeServer(
      prefs({ colors: ["navy"], updatedAt: "2026-12-05T10:00:00Z" }),
    );
    await syncStyle(store, server);
    expect(server.put).not.toHaveBeenCalled();
    expect(store.read().prefs.colors).toEqual(["navy"]);
  });

  it("without a guest choice the account's preferences come to this browser", async () => {
    const store = newStore();
    const server = fakeServer(
      prefs({ fits: ["oversized"], updatedAt: "2026-12-05T10:00:00Z" }),
    );
    await syncStyle(store, server);
    expect(server.put).not.toHaveBeenCalled();
    expect(store.read().prefs.fits).toEqual(["oversized"]);
  });

  it("a refused guest choice (a brand gone) gives way to the account's", async () => {
    const store = newStore();
    store.change(prefs({ brands: ["gone"] }));
    const server = fakeServer(
      prefs({ colors: ["navy"], updatedAt: "2026-12-01T00:00:00Z" }),
    );
    server.put.mockRejectedValueOnce(new ApiError(400, "VALIDATION_FAILED"));
    await syncStyle(store, server);
    expect(store.read().prefs.colors).toEqual(["navy"]);
    expect(store.read().unsent).toBe(false);
  });

  it("a network failure keeps the choice for the next visit", async () => {
    const store = newStore();
    store.change(prefs({ colors: ["red"] }));
    const server = fakeServer(EMPTY_STYLE);
    server.put.mockRejectedValueOnce(new ApiError(503, "SERVICE_UNAVAILABLE"));
    await expect(syncStyle(store, server)).rejects.toBeInstanceOf(ApiError);
    expect(store.read().unsent).toBe(true);
    expect(store.read().prefs.colors).toEqual(["red"]);
  });

  it("a guest's save stays here; a buyer's goes to the account", async () => {
    const store = newStore();
    const server = fakeServer(EMPTY_STYLE);
    await saveStyle(prefs({ colors: ["red"] }), false, store, server);
    expect(server.put).not.toHaveBeenCalled();
    expect(store.read().unsent).toBe(true);
    await saveStyle(prefs({ colors: ["red"] }), true, store, server);
    expect(server.put).toHaveBeenCalledTimes(1);
    expect(store.read().unsent).toBe(false);
  });
});

/* ---------- ranking ---------- */

describe("styleMatch", () => {
  const p = prefs({
    brands: ["mint"],
    colors: ["black"],
    dislikedColors: ["orange"],
    categories: ["dresses"],
    budgetMaxUah: 2000,
    topSizes: ["M"],
    styles: ["ethno"],
  });

  it("raises a favourite brand, a liked colour, a category, the budget, a size, a style", () => {
    const m = styleMatch(
      card({
        brandName: "MINT",
        colors: [{ name: "чорний" }],
        category: "dresses",
        priceUah: 1800,
        sizes: [{ label: "M", available: true }],
        name: "Сукня з вишивкою",
      }),
      p,
      undefined,
      brandKey,
    );
    expect(m.reasons).toEqual(
      expect.arrayContaining([
        "brand",
        "color",
        "category",
        "inBudget",
        "size",
        "style",
      ]),
    );
    expect(m.matched).toBe(true);
  });

  it("lowers a «Не люблю» colour, and such a card is never «Під тебе»", () => {
    const m = styleMatch(
      card({ colors: [{ name: "помаранчевий" }], category: "dresses" }),
      p,
      undefined,
      brandKey,
    );
    expect(m.reasons).toContain("dislikedColor");
    expect(m.matched).toBe(false);
  });

  it("a fitting price alone is not «Під тебе»", () => {
    const m = styleMatch(
      card({ priceUah: 500 }),
      prefs({ budgetMaxUah: 2000 }),
    );
    expect(m.score).toBeGreaterThan(0);
    expect(m.matched).toBe(false);
  });

  it("a size counts only when in stock, matched by its parts", () => {
    const top = prefs({ topSizes: ["S"], bottomSizes: ["28"] });
    expect(
      hasBuyerSize(card({ sizes: [{ label: "XS/S", available: true }] }), top),
    ).toBe(true);
    expect(
      hasBuyerSize(card({ sizes: [{ label: "S", available: false }] }), top),
    ).toBe(false);
    expect(
      hasBuyerSize(
        card({
          category: "trousers",
          sizes: [{ label: "W28/32", available: true }],
        }),
        top,
      ),
    ).toBe(true);
    expect(hasBuyerSize(card({}), top)).toBeNull();
  });
});

describe("personalOrder", () => {
  function catalogue(): RankableCard[] {
    // 12 cards of the favourite brand in black, 12 of six other brands.
    const favourite = Array.from({ length: 12 }, (_, i) =>
      card({ id: `fav${i}`, brandName: "Mint", colors: [{ name: "чорний" }] }),
    );
    const others = Array.from({ length: 12 }, (_, i) =>
      card({ id: `oth${i}`, brandName: `Бренд ${i % 6}` }),
    );
    // The incoming order: the others first.
    return [...others, ...favourite];
  }
  const p = prefs({ brands: ["mint"], colors: ["black"] });

  it("is a soft boost: every card stays, the matching ones come earlier", () => {
    const cards = catalogue();
    const ordered = personalOrder(cards, p, { brandKeyOf: brandKey });
    expect(new Set(ordered.map((c) => c.id))).toEqual(
      new Set(cards.map((c) => c.id)),
    );
    expect(ordered).toHaveLength(cards.length);
    expect(ordered[0]?.brandName).toBe("Mint");
  });

  it("keeps a diverse share: every 4th place goes to another brand (25%)", () => {
    const ordered = personalOrder(catalogue(), p, { brandKeyOf: brandKey });
    const first = ordered.slice(0, 16);
    const diverse = first.filter((c) => c.brandName !== "Mint").length;
    expect(diverse / first.length).toBeGreaterThanOrEqual(0.2);
    expect(diverse / first.length).toBeLessThanOrEqual(0.3);
    for (let place = DIVERSE_EVERY; place <= 16; place += DIVERSE_EVERY) {
      expect(ordered[place - 1]?.brandName).not.toBe("Mint");
    }
  });

  it("puts «Не люблю» colours after the others", () => {
    const disliked = card({ id: "orange", colors: [{ name: "помаранчевий" }] });
    const plain = Array.from({ length: 6 }, () => card({}));
    const ordered = personalOrder(
      [disliked, ...plain],
      prefs({ dislikedColors: ["orange"] }),
    );
    expect(ordered[ordered.length - 1]?.id).toBe("orange");
    expect(ordered).toHaveLength(7);
  });

  it("without preferences (or with the switch off upstream) the order is unchanged", () => {
    const cards = catalogue();
    expect(personalOrder(cards, EMPTY_STYLE)).toBe(cards);
  });
});

/* ---------- pages ---------- */

function html(node: ReactNode): string {
  return renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("pages", () => {
  it("/account/style offers every group, «Твоя стрічка», «Зберегти» and «Скинути все»", () => {
    const page = html(<StylePage />);
    for (const text of [
      styleTexts.pageTitle,
      styleTexts.brandsTitle,
      // One row of colours (three states by tap) instead of «Люблю» / «Не люблю».
      styleTexts.colorsHint,
      styleTexts.stylesTitle,
      styleTexts.styles.ethno,
      styleTexts.topSizes,
      styleTexts.bottomSizes,
      styleTexts.budgetTitle,
      styleTexts.categoriesTitle,
      styleTexts.fitsTitle,
      styleTexts.fits.oversized,
      styleTexts.occasionsTitle,
      styleTexts.occasions.travel,
      styleTexts.summaryTitle,
      styleTexts.save,
      styleTexts.reset,
    ]) {
      expect(page).toContain(text.replace(/'/g, "&#x27;"));
    }
  });

  it("«Твій стиль» on /account, nothing chosen: «✎ Налаштувати» in the head, the hint, «Налаштувати стиль →»; no gold button", () => {
    const block = html(<StyleAccountBlock />);
    expect(block).toContain(styleTexts.accountTitle);
    expect(block).toContain(styleTexts.accountHintEmpty);
    expect(block).toMatch(
      /class="[^"]*cardHead[^"]*"><h2[\s\S]*?<\/h2><a (?=[^>]*editLink)(?=[^>]*href="\/account\/style")[^>]*>[\s\S]*?<span>Налаштувати<\/span><\/a><\/div>/,
    );
    expect(block).toMatch(
      /<a (?=[^>]*cardLink)(?=[^>]*href="\/account\/style")[^>]*>Налаштувати стиль<span aria-hidden="true"> →<\/span>/,
    );
    expect(block).not.toContain("goldLink");
  });

  it("«Твій стиль», chosen: brands (3 + «+N»), colour circles, size chips; grey labels", () => {
    const block = html(
      <StyleAccountView
        prefs={prefs({
          brands: ["a", "b", "c", "d", "e"],
          colors: ["navy", "white"],
          topSizes: ["S", "M"],
          bottomSizes: ["M", "28"],
        })}
        brandName={(key) => key.toUpperCase()}
      />,
    );
    expect(block).toContain("A, B, C +2");
    expect(block).not.toContain(styleTexts.accountHintEmpty);
    expect(block).not.toContain(styleTexts.configureStyle);
    for (const label of [
      styleTexts.accountBrands,
      styleTexts.accountColors,
      styleTexts.accountSizes,
    ]) {
      expect(block).toContain(`<dt>${label}</dt>`);
    }
    expect(block.match(/class="[^"]*styleSwatch_/g)).toHaveLength(2);
    expect(
      [...block.matchAll(/class="[^"]*styleSize_[^"]*">([^<]+)</g)].map(
        (match) => match[1],
      ),
    ).toEqual(["S", "M", "28"]);
    expect(brandsSummary(["A", "B"])).toBe("A, B");
    expect(chosenSizes(prefs({ topSizes: ["M"], bottomSizes: ["M"] }))).toEqual(
      ["M"],
    );
  });

  it("«Твій стиль», only a style or budget chosen: the three fields say «Не вибрано»", () => {
    const block = html(
      <StyleAccountView prefs={prefs({ styles: ["casual"] })} />,
    );
    expect(block.split(styleTexts.accountNotChosen)).toHaveLength(4);
  });
});
