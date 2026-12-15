import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BrandSummary, FeedCard } from "../../api/types";
import { catalogMenuTexts as t } from "../messages";
import { newestDeck } from "../../features/feed/FeedPage";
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

  it("no «Каталог» heading (the panel keeps its name); «Переглянути все →» in each card's title row", () => {
    expect(html).not.toMatch(/<h2[^>]*>Каталог<\/h2>/);
    expect(html).toContain(`aria-label="${t.title}"`);
    expect(html).toMatch(
      new RegExp(`data-group="outer"[^>]*>${t.groupAll}</a>`),
    );
    // The title, then the link, in one row, before the categories.
    expect(html).toMatch(
      /class="[^"]*groupHead[^"]*"><h3[^>]*>[\s\S]*?<\/h3><a[^>]*data-group="outer"[\s\S]*?<\/a><\/div><ul/,
    );
    expect(html).toContain(
      `aria-label="${t.groupCountLabel("Верхній одяг", 12)}"`,
    );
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

  it("on top: the swipe tile first, «Популярне» beside it; «Колір» among the groups' cards", () => {
    const top =
      /data-top="">([\s\S]*?)<div class="[^"]*groups/.exec(html)?.[1] ?? "";
    expect(top.indexOf("data-swipe")).toBeGreaterThanOrEqual(0);
    expect(top.indexOf("data-swipe")).toBeLessThan(top.indexOf("data-popular"));
    // Nothing after the groups: the swipe tile is no longer at the bottom.
    const groups = html.slice(html.indexOf("data-groups"));
    expect(groups).not.toContain("data-swipe");
    expect(groups).toContain('data-color="black"');
  });

  it("the swipe tile: «Свайпати жіноче» and all its things", () => {
    expect(html).toContain(t.swipe.women);
    // The pill shows «23»; a screen reader hears «23 речі».
    expect(html).toMatch(/aria-hidden="true">23<\/span>/);
    expect(html).toContain("23 речі");
  });

  it("the swipe tile is a cherry pill: 52px, the banner's tokens, a white count pill", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(
      "src/shared/CatalogMenu/CatalogMenu.module.css",
      "utf8",
    );
    const rule = (selector: string) =>
      new RegExp(
        `\\n${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`,
      ).exec(css)?.[1] ?? "";
    const tile = rule(".menu .swipeTile");
    expect(tile).toContain("display: inline-flex;");
    expect(tile).toContain("height: var(--menu-swipe-height);");
    expect(tile).toContain("border-radius: var(--radius-pill);");
    expect(tile).toContain("background-color: var(--hero-cta-background);");
    expect(tile).toContain("color: var(--hero-cta-text);");
    expect(rule(".menu .swipeTile:hover")).toContain(
      "background-color: var(--hero-cta-background-hover);",
    );
    expect(rule(".swipeTitle")).toContain("text-transform: uppercase;");
    expect(rule(".swipeCount")).toContain(
      "background-color: var(--menu-swipe-count-background);",
    );
    expect(rule(".swipeIcon")).not.toContain("--color-gold");
    // The header's «Свайпати» icon (SwipeIcon, stroke 2), white as the pill's text.
    expect(rule(".swipeIcon")).toContain("color: currentColor;");
    const source = readFileSync(
      "src/shared/CatalogMenu/CatalogMenu.tsx",
      "utf8",
    );
    expect(source).toMatch(
      /className=\{styles\.swipeIcon\}[^>]*>\s*(\{\/\*[\s\S]*?\*\/\}\s*)?<SwipeIcon \/>/,
    );
    expect(source).not.toContain("<HandIcon");
    const tokens = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokens).toContain("--menu-swipe-height: 52px;");
    expect(tokens).toContain(
      "--menu-swipe-count-background: rgb(255 255 255 / 0.18);",
    );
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
    // «Свайпати новинки»: the feed with the newest first, not the plain /feed of every card.
    expect(hrefs(html, "data-swipe")).toEqual(["/feed?sort=newest"]);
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
    expect(swipeHref(null, [], { newest: true })).toBe("/feed?sort=newest");
    expect(
      itemHref({ key: "skirts", category: "skirts" }, { newest: true }),
    ).toBe("/categories?category=skirts&sort=newest");
    expect(
      shownGroups(new Set(["home"]), null).map((g) => g.group.key),
    ).toEqual(["home"]);
  });
});

describe("«Свайпати новинки»: the feed deals the newest cards first", () => {
  const card = (id: string, publishedAt: string) =>
    ({
      id,
      name: id,
      brandName: "B",
      priceUah: 100,
      photoUrl: `https://cdn.example.com/${id}.jpg`,
      productUrl: `https://b.example/${id}`,
      publishedAt,
    }) as FeedCard;
  const cards = [
    card("old", "2026-10-01T10:00:00Z"),
    card("newest", "2026-12-10T10:00:00Z"),
    card("mid", "2026-11-15T10:00:00Z"),
  ];

  it("by publishedAt, the newest first; the cards on screen keep their places", () => {
    expect(newestDeck(cards).map((entry) => entry.card.id)).toEqual([
      "newest",
      "mid",
      "old",
    ]);
    expect(newestDeck(cards, ["old"]).map((entry) => entry.card.id)).toEqual([
      "old",
      "newest",
      "mid",
    ]);
  });

  it("the feed reads ?sort=newest for its deck", () => {
    const source = readFileSync("src/features/feed/FeedPage.tsx", "utf8");
    expect(source).toContain('chosenSortOf(stepSearch) === "newest"');
    expect(source).toMatch(
      /newestFirst\s*\?[\s\S]{0,200}?newestDeck\(\s*unviewed,/,
    );
    expect(source).toMatch(/newestFirst\s*\?\s*newestDeck\(rest\)/);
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

  it("laptop: sections 240px | swipe + popular on top | group cards in 3 columns, 4 from 1440px", () => {
    expect(desktop).toMatch(/grid-template-columns: 240px minmax\(0, 1fr\)/);
    expect(css).not.toContain("panelTitle");
    expect(css).not.toContain(".aside");
    expect(css).toMatch(/\.top \{[^}]*display: flex;[^}]*flex-wrap: wrap;/);
    expect(desktop).toMatch(/\.top \.popular \{\s*flex: 1 1 360px;/);
    expect(desktop).toMatch(
      /\.groups \{[^}]*display: grid;[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);[^}]*align-items: start;/,
    );
    expect(css).toMatch(
      /@media \(min-width: 1440px\) \{[^@]*\.groups \{\s*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/,
    );
    // The title row: the title left, «Переглянути все →» right; long titles never hyphenated.
    expect(css).toMatch(
      /\.groupHead \{[^}]*display: flex;[^}]*justify-content: space-between;/,
    );
    expect(css).toMatch(
      /\.menu \.blockTitle,\s*\.menu \.groupTitle,\s*\.summary \{[^}]*hyphens: none;/,
    );
    // Dense categories.
    expect(desktop).toMatch(
      /\.menu \.itemLink \{[^}]*min-height: 0;[^}]*line-height: var\(--catalog-menu-item-line-height\);/,
    );
    // No «›» on a laptop; the phone keeps them (its second level).
    expect(desktop).toMatch(/\.sectionArrow \{\s*display: none;/);
    expect(css.slice(0, css.indexOf("@media"))).not.toMatch(
      /\.sectionArrow \{[^}]*display: none/,
    );
  });

  it("laptop: a milky dropdown under the header, content-wide, ≤ 70vh, a shadow, scrolls inside", () => {
    expect(desktop).toMatch(
      /\.panel \{[^}]*top: 100%;[^}]*width: min\(\s*100%,\s*var\(--container-wide\) \+ 2 \* var\(--catalog-menu-panel-padding\)\s*\);[^}]*max-height: var\(--catalog-menu-panel-max-height\);[^}]*margin-inline: auto;[^}]*overflow-y: auto;[^}]*overscroll-behavior: contain;[^}]*background-color: var\(--color-cream\);[^}]*box-shadow: var\(--shadow-lg\);/,
    );
    const tokens = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokens).toContain("--catalog-menu-panel-max-height: 70vh;");
    // The darkened page under it.
    expect(css).toMatch(
      /\.backdrop \{[^}]*background-color: var\(--color-backdrop-soft\);/,
    );
  });

  it("the /account look: white cards in the warm frame, gold titles, no grey fills", () => {
    // Every block is a card: the /account card's frame, radius, padding and white.
    const cards = css.match(/((?:[.\w ]+,\s*)+[.\w ]+) \{([^}]*)\}/g) ?? [];
    const card = cards.find((rule) => rule.includes(".accordion,"));
    for (const selector of [
      ".sections",
      ".popular",
      ".menu .group",
      ".accordion",
      ".colors",
      ".brands",
      ".looks",
    ]) {
      expect(card).toContain(selector);
    }
    expect(card).toContain(
      "border: var(--border-width) solid var(--color-cream-border);",
    );
    expect(card).toContain("border-radius: var(--catalog-menu-card-radius);");
    expect(card).toContain("background-color: var(--color-surface);");
    expect(card).toContain("padding: var(--catalog-menu-card-padding);");
    // The /account cards' radius; tighter than there: 12px apart, 16px × 20px inside.
    const tokens = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokens).toContain("--catalog-menu-gap: 12px;");
    expect(tokens).toContain(
      "--catalog-menu-card-radius: var(--account-card-radius);",
    );
    expect(tokens).toContain(
      "--catalog-menu-card-padding: var(--space-2) 20px;",
    );
    // The phone's sheet is milky too; its title gold.
    expect(css).toMatch(
      /\.sheet \{[^}]*background-color: var\(--color-cream\);/,
    );
    expect(css).toMatch(
      /\.menu \.sheetTitle \{[^}]*color: var\(--color-gold-text\);/,
    );
    // Gold, uppercase, spaced card titles.
    expect(css).toMatch(
      /\.menu \.blockTitle,\s*\.menu \.groupTitle,\s*\.summary \{[^}]*color: var\(--color-gold-text\);[^}]*letter-spacing: var\(--letter-spacing-wide\);[^}]*text-transform: uppercase;/,
    );
    // The sections: grey rows, the active one dark and bolder, no fill.
    expect(css).toMatch(
      /\.menu \.sectionButton \{[^}]*color: var\(--color-text-muted\);/,
    );
    expect(css).toMatch(
      /\.menu \.sectionButton\[aria-current="true"\] \{[^}]*border: none;[^}]*background-color: transparent;[^}]*color: var\(--color-text\);/,
    );
    expect(css).not.toContain("--color-offwhite");
    // The chips: white pills in the warm frame; the group's link gold.
    expect(css).toMatch(
      /\.menu \.popularLink \{[^}]*border: var\(--border-width\) solid var\(--color-cream-border\);[^}]*border-radius: var\(--radius-pill\);[^}]*background-color: var\(--color-surface\);/,
    );
    expect(css).toMatch(
      /\.menu \.groupLink \{[^}]*color: var\(--color-gold-text-deep\);/,
    );
  });

  it("the laptop button is always gold; darker with a light wash on hover and open; only tokens, no raw hex colours", () => {
    // Phone / tablet: white text (the header's link colour).
    expect(css).toMatch(
      /\.menu \.trigger \{[^}]*color: var\(--header-link-color\);/,
    );
    // Laptop: the gold 1.5px frame, gold icon and text, no fill, rounded.
    expect(desktop).toMatch(
      /\.menu \.trigger \{[^}]*border: var\(--header-catalog-border-width\) solid var\(--color-gold\);[^}]*border-radius: var\(--header-catalog-radius\);[^}]*background-color: transparent;[^}]*color: var\(--color-gold\);/,
    );
    expect(desktop).toMatch(
      /\.menu \.trigger:hover:not\(:disabled\),\s*\.menu \.trigger\[aria-expanded="true"\] \{[^}]*solid var\(--color-gold-hover\);[^}]*background-color: color-mix\(in srgb, var\(--color-gold\) 12%, transparent\);[^}]*color: var\(--color-gold-hover\);/,
    );
    // Keyboard: a gold ring.
    expect(desktop).toMatch(
      /\.menu \.trigger:focus-visible \{[^}]*outline: var\(--focus-ring-width\) solid var\(--color-gold\);/,
    );
    expect(css).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });
});
