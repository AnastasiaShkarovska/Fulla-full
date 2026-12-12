import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BrandSummary, FeedCard } from "../../api/types";
import { catalogMenuTexts as t } from "../messages";
import {
  CatalogMenuView,
  photosOfLooks,
  type CatalogMenuData,
  type CatalogMenuViewProps,
} from "./CatalogMenu";
import {
  CATALOG_SECTIONS,
  HOVER_DELAY_MS,
  closeOn,
  colorHref,
  hoverIntent,
  itemHref,
  lookHref,
  sectionAfterKey,
  shownGroups,
  swipeHref,
} from "./catalogMenuRules";

const DATA: CatalogMenuData = {
  categories: {
    women: ["tops", "dresses", "outerwear"],
    men: ["shirts", "trousers"],
  },
  counts: {
    women: { tops: 4, dresses: 7, outerwear: 12 },
    men: { shirts: 3, trousers: 5 },
  },
};

function render(props: Partial<CatalogMenuViewProps> = {}): string {
  return renderToString(
    <MemoryRouter>
      <CatalogMenuView
        open
        desktop
        section="women"
        season="WINTER"
        data={DATA}
        {...props}
      />
    </MemoryRouter>,
  );
}

const hrefs = (html: string, attr: string) =>
  [...html.matchAll(new RegExp(`<a [^>]*${attr}[^>]*>`, "g"))].map((m) =>
    /href="([^"]*)"/.exec(m[0])![1]!.replaceAll("&amp;", "&"),
  );

const dataValues = (html: string, attr: string) =>
  [...html.matchAll(new RegExp(`${attr}="([^"]*)"`, "g"))].map((m) => m[1]!);

describe("the «⊞ КАТАЛОГ» button", () => {
  it("closed: ⊞, aria-expanded=false and aria-controls; the word «Каталог»", () => {
    const html = render({ open: false });
    expect(html).toMatch(
      /<button[^>]*aria-expanded="false"[^>]*aria-controls="[^"]+"/,
    );
    expect(html).toContain(`aria-label="${t.open}"`);
    expect(html).toContain(`>${t.trigger}<`);
    expect(html).toContain('<rect x="4" y="4"');
    expect(html).not.toContain("data-catalog-panel");
  });

  it("open: the icon turns into ✕, the word stays «Каталог»; aria-controls names the panel", () => {
    const html = render();
    expect(html).toMatch(/aria-expanded="true"/);
    expect(html).toContain(`aria-label="${t.close}"`);
    expect(html).toContain(`>${t.trigger}<`);
    expect(html).toContain('d="M6 6l12 12M18 6 6 18"');
    const controls = /aria-controls="([^"]+)"/.exec(html)![1]!;
    expect(html).toContain(`id="${controls}"`);
  });
});

describe("closing: Esc, a click outside, the focus back on the button", () => {
  it("Esc closes and returns the focus; other keys do nothing", () => {
    expect(closeOn({ kind: "key", key: "Escape" })).toBe("focus");
    expect(closeOn({ kind: "key", key: "Enter" })).toBeNull();
  });

  it("a press outside closes (the focus stays where it went), inside does not", () => {
    expect(closeOn({ kind: "pointer", inside: false })).toBe("quiet");
    expect(closeOn({ kind: "pointer", inside: true })).toBeNull();
  });

  it("the darkened page is a close target on a laptop", () => {
    expect(render()).toContain("data-catalog-backdrop");
  });
});

describe("the sections", () => {
  afterEach(() => vi.useRealTimers());

  it("six sections with «Сезон: зима»; the active one is marked", () => {
    const html = render({ section: "men" });
    expect(dataValues(html, "data-section").slice(0, 6)).toEqual([
      ...CATALOG_SECTIONS,
    ]);
    expect(html).toContain("Сезон: зима");
    expect(html).toMatch(/data-section="men"[^>]*aria-current="true"/);
    expect(html).not.toMatch(/data-section="women"[^>]*aria-current/);
  });

  it("the hover waits 120 ms; a move on to another section drops the first", () => {
    vi.useFakeTimers();
    const chosen: string[] = [];
    const hover = hoverIntent<string>((s) => chosen.push(s));
    hover.enter("brands");
    vi.advanceTimersByTime(HOVER_DELAY_MS - 20);
    hover.enter("looks");
    vi.advanceTimersByTime(HOVER_DELAY_MS - 1);
    expect(chosen).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(chosen).toEqual(["looks"]);
    hover.enter("new");
    hover.cancel();
    vi.advanceTimersByTime(HOVER_DELAY_MS * 2);
    expect(chosen).toEqual(["looks"]);
  });

  it("↑ / ↓ move between the sections (round), Home / End", () => {
    expect(sectionAfterKey("women", "ArrowDown")).toBe("men");
    expect(sectionAfterKey("women", "ArrowUp")).toBe("season");
    expect(sectionAfterKey("season", "ArrowDown")).toBe("women");
    expect(sectionAfterKey("looks", "Home")).toBe("women");
    expect(sectionAfterKey("men", "End")).toBe("season");
    expect(sectionAfterKey("men", "x")).toBeNull();
  });

  it("switching the section switches the content", () => {
    const women = render({ section: "women" });
    const men = render({ section: "men" });
    expect(women).toMatch(/role="region" aria-label="Жіноче"/);
    expect(hrefs(women, "data-swipe")).toEqual(["/feed?gender=women"]);
    expect(hrefs(men, "data-swipe")).toEqual(["/feed?gender=men"]);
    expect(dataValues(men, "data-group")).toEqual(["top", "bottom"]);
  });
});

describe("«Жіноче»: popular, categories, swipe tile, colours", () => {
  const html = render();

  it("«Популярне»: quick searches with the section and category, only where things are", () => {
    const popular = hrefs(html, 'class="[^"]*popularLink');
    expect(popular).toContain(
      "/search?gender=women&category=outerwear&q=%D0%BF%D1%83%D1%85%D0%BE%D0%B2",
    );
    expect(decodeURIComponent(popular[0]!)).toBe(
      "/search?gender=women&category=outerwear&q=пухов",
    );
    // No knitwear, trousers or jackets in this section: those quick links are hidden.
    expect(popular.join(" ")).not.toMatch(/knitwear|trousers|jackets/);
    expect(popular.length).toBeLessThanOrEqual(8);
  });

  it("only the categories with things; groups with «· N»", () => {
    expect(dataValues(html, "data-group")).toEqual(["outer", "top", "dresses"]);
    expect(html).toContain("· 12");
    expect(html).toContain("· 7");
    // Empty categories never show: no jumpsuits, no jackets («Жакети»), no «Низ».
    expect(dataValues(html, "data-item")).toEqual([
      "coats",
      "puffers",
      "trenches",
      "tees",
      "dresses",
    ]);
  });

  it("a group opens all its categories, a subcategory its category + word", () => {
    expect(hrefs(html, 'data-group="outer"')).toEqual([
      "/categories?gender=women&category=outerwear",
    ]);
    expect(decodeURIComponent(hrefs(html, 'data-item="trenches"')[0]!)).toBe(
      "/search?gender=women&category=outerwear&q=тренч",
    );
    expect(hrefs(html, 'data-item="dresses"')).toEqual([
      "/categories?gender=women&category=dresses",
    ]);
  });

  it("the swipe tile: «Свайпати жіноче» and all its things", () => {
    expect(html).toContain(t.swipe.women);
    expect(html).toContain("23 речі");
  });

  it("9 colour circles with their names, each to the section's colour", () => {
    expect(dataValues(html, "data-color")).toHaveLength(9);
    expect(hrefs(html, 'data-color="beige"')).toEqual([
      "/categories?gender=women&color=beige",
    ]);
    expect(html).toContain('aria-label="Колір: Бежевий"');
    expect(colorHref("black", "men")).toBe(
      "/categories?gender=men&color=black",
    );
  });

  it("while the counts load: the list at once, no numbers", () => {
    const loading = render({ data: { categories: DATA.categories } });
    expect(dataValues(loading, "data-group")).toEqual([
      "outer",
      "top",
      "dresses",
    ]);
    expect(loading).not.toContain("· ");
    expect(loading).not.toContain("речі");
  });

  it("while the categories load: a status line", () => {
    expect(render({ data: { categories: null } })).toContain(t.loading);
    expect(render({ data: { categories: null, failed: true } })).toContain(
      t.error,
    );
  });
});

describe("«Бренди», «Образи», «Новинки», «Сезон»", () => {
  const brand = (key: string, count: number, logoUrl: string | null) =>
    ({
      key,
      name: key.toUpperCase(),
      logoUrl,
      productCount: count,
    }) as BrandSummary;

  it("brands: the most products first, a logo or the name, a link to the brand's page", () => {
    const html = render({
      section: "brands",
      data: {
        ...DATA,
        brands: [
          brand("mint", 3, null),
          brand("gepur", 9, "https://cdn.example/g.png"),
          brand("evil", 5, "javascript:alert(1)"),
        ],
      },
    });
    expect(dataValues(html, "data-brand")).toEqual(["gepur", "evil", "mint"]);
    expect(hrefs(html, 'data-brand="gepur"')).toEqual(["/?brand=gepur"]);
    expect(html).toContain('src="https://cdn.example/g.png"');
    expect(html).not.toContain("javascript:");
    expect(html).toContain(t.allBrands);
  });

  it("looks: one tile per theme with its photo, to the feed with the theme's filters", () => {
    const html = render({
      section: "looks",
      data: { ...DATA, lookPhotos: { beige: "https://img.example/b.jpg" } },
    });
    expect(dataValues(html, "data-look")).toEqual([
      "date",
      "beige",
      "office",
      "warm",
    ]);
    expect(html).toContain("Все в бежевому");
    expect(hrefs(html, 'data-look="beige"')).toEqual([
      "/feed?color=beige&color=milky&color=cream",
    ]);
    expect(html).toContain('src="https://img.example/b.jpg"');
  });

  it("a look's photo is its first fitting thing", () => {
    const card = (id: string, name: string, colors: string[]): FeedCard =>
      ({
        id,
        name,
        brandName: "B",
        priceUah: 1000,
        photoUrl: `https://img.example/${id}.jpg`,
        productUrl: "https://b.example",
        brandStoreCities: [],
        colors: colors.map((c) => ({ name: c, hex: null })),
      }) as FeedCard;
    const photos = photosOfLooks([
      card("1", "Футболка", ["чорний"]),
      card("2", "Сорочка", ["бежевий"]),
    ]);
    expect(photos.beige).toBe("https://img.example/2.jpg");
    expect(
      lookHref({
        key: "x",
        seasons: [],
        categories: ["suits"],
        colors: [],
        words: [],
      }),
    ).toBe("/feed?category=suits");
  });

  it("«Новинки»: both sections, every link newest first, «Свайпати новинки»", () => {
    const html = render({ section: "new" });
    const links = [
      ...hrefs(html, "data-group"),
      ...hrefs(html, "data-item"),
      ...hrefs(html, 'class="[^"]*popularLink'),
    ];
    expect(links.length).toBeGreaterThan(5);
    for (const link of links) expect(link).toContain("sort=newest");
    expect(dataValues(html, "data-group")).toEqual([
      "outer",
      "top",
      "bottom",
      "dresses",
    ]);
    expect(html).toContain(t.swipe.new);
  });

  it("«Сезон» (winter): only outerwear and knitwear, «Свайпати сезон»", () => {
    const html = render({ section: "season" });
    expect(dataValues(html, "data-group")).toEqual(["outer"]);
    expect(hrefs(html, "data-swipe")).toEqual([
      "/feed?category=outerwear&category=knitwear",
    ]);
    expect(html).toContain("12 речей");
  });

  it("swipeHref and itemHref with the newest sort", () => {
    expect(swipeHref(null)).toBe("/feed");
    expect(
      itemHref({ key: "skirts", category: "skirts" }, { newest: true }),
    ).toBe("/categories?category=skirts&sort=newest");
    expect(
      shownGroups(new Set(["home"]), null).map((g) => g.group.key),
    ).toEqual(["home"]);
  });
});

describe("phone and tablet (< 1024px): a full-screen dialog in two levels", () => {
  it("level 1: «Каталог», ✕ and the list of sections, nothing else", () => {
    const html = render({ desktop: false });
    expect(html).toMatch(/role="dialog"[^>]*aria-modal="true"/);
    expect(html).toContain('data-level="1"');
    expect(html).toMatch(/<h2[^>]*>Каталог<\/h2>/);
    expect(dataValues(html, "data-section")).toEqual([...CATALOG_SECTIONS]);
    expect(html).not.toContain(t.back);
    expect(html).not.toContain("data-catalog-backdrop");
    expect(html).not.toContain("data-group");
  });

  it("level 2: «← Назад», popular chips, groups as an accordion, swipe tile and colours", () => {
    const html = render({ desktop: false, level2: true });
    expect(html).toContain('data-level="2"');
    expect(html).toContain(`aria-label="${t.backLabel}"`);
    expect(html).toMatch(/<h2[^>]*>Жіноче<\/h2>/);
    expect(html).toContain("data-popular");
    expect(dataValues(html, "data-summary")).toEqual([
      "outer",
      "top",
      "dresses",
    ]);
    expect(html).toMatch(/<details[^>]*>/);
    expect(html).toContain("data-swipe");
    expect(dataValues(html, "data-color")).toHaveLength(9);
  });
});

describe("the look (CSS)", () => {
  const css = readFileSync(
    "src/shared/CatalogMenu/CatalogMenu.module.css",
    "utf8",
  );
  const desktop = css.slice(css.indexOf("@media (min-width: 1024px)"));

  it("laptop: sections 240px | popular 220px | categories in 2 columns | right 260px", () => {
    expect(desktop).toMatch(/grid-template-columns: 240px minmax\(0, 1fr\)/);
    expect(desktop).toMatch(
      /grid-template-columns: 220px minmax\(0, 1fr\) 260px/,
    );
    expect(desktop).toMatch(/\.groups \{[^}]*columns: 2;/);
  });

  it("laptop: white, a shadow, under the header, scrolls inside", () => {
    expect(desktop).toMatch(
      /\.panel \{[^}]*top: 100%;[^}]*max-height: calc\(100dvh - 100%\);[^}]*overflow-y: auto;[^}]*background-color: var\(--color-white\);[^}]*box-shadow: var\(--shadow-lg\);/,
    );
  });

  it("the button is white in a rounded frame, gold only under the mouse; only tokens, no raw hex colours", () => {
    // White text (the header's link colour), closed and open.
    expect(css).toMatch(
      /\.menu \.trigger \{[^}]*color: var\(--header-link-color\);/,
    );
    // Laptop: the white 1.5px frame with rounded corners, all from tokens.
    expect(desktop).toMatch(
      /\.menu \.trigger \{[^}]*border: var\(--header-catalog-border-width\) solid\s+var\(--header-catalog-border\);[^}]*border-radius: var\(--header-catalog-radius\);/,
    );
    // Gold only in :hover inside @media (hover: hover), nowhere else.
    const hover = desktop.match(
      /@media \(hover: hover\) \{\s*\.menu \.trigger:hover:not\(:disabled\) \{([^}]*)\}/,
    );
    expect(hover?.[1]).toContain("border-color: var(--color-gold);");
    expect(hover?.[1]).toContain("color: var(--color-gold);");
    const goldTriggerRules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(
        ([, selector, body]) =>
          selector!.includes(".trigger") && body!.includes("--color-gold"),
      )
      .map(([, selector]) => selector!.trim().split("\n").pop()!.trim());
    expect(goldTriggerRules).toEqual([".menu .trigger:hover:not(:disabled)"]);
    // Keyboard focus stays white, with a visible ring.
    expect(desktop).toMatch(
      /\.menu \.trigger:focus-visible \{[^}]*outline: var\(--focus-ring-width\) solid var\(--header-catalog-border\);/,
    );
    expect(css).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });
});
