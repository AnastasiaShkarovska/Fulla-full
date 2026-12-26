import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { FeedCard } from "../../api/types";
import { catalogMenuTexts as t } from "../messages";
import { newestDeck } from "../../features/feed/FeedPage";
import {
  BRANDS_HREF,
  CatalogMenuView,
  LOOKS_HREF,
  type CatalogMenuData,
  type CatalogMenuViewProps,
} from "./CatalogMenu";
import {
  LOOK_THEMES,
  NEW_HREF,
  WEEKLY_LOOK_DAYS,
  closeOn,
  indexAfterKey,
  itemHref,
  lookHref,
  menuColumns,
  shownGroups,
  swipeHref,
  weeklyLook,
} from "./catalogMenuRules";

const LOOK = {
  theme: LOOK_THEMES[1]!,
  photo: "https://img.example/look.jpg",
  items: 5,
  brands: 3,
};

const DATA: CatalogMenuData = {
  categories: {
    women: ["tops", "dresses", "suits", "outerwear", "home"],
    men: ["shirts", "trousers"],
  },
  counts: {
    women: { tops: 4, dresses: 7, suits: 2, outerwear: 12, home: 1 },
    men: { shirts: 3, trousers: 5 },
  },
  look: LOOK,
};

function render(props: Partial<CatalogMenuViewProps> = {}): string {
  return renderToString(
    <MemoryRouter>
      <CatalogMenuView open desktop section="women" data={DATA} {...props} />
    </MemoryRouter>,
  );
}

const hrefs = (html: string, attr: string) =>
  [...html.matchAll(new RegExp(`<a [^>]*${attr}[^>]*>`, "g"))].map((m) =>
    /href="([^"]*)"/.exec(m[0])![1]!.replaceAll("&amp;", "&"),
  );

const dataValues = (html: string, attr: string) =>
  [...html.matchAll(new RegExp(`${attr}="([^"]*)"`, "g"))].map((m) => m[1]!);

const text = (html: string) => html.replaceAll("<!-- -->", "");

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

describe("laptop (≥ 1024px): the left column", () => {
  it("Жіноче, Чоловіче, Бренди, Образи, Події, Новинки in this order, no icons; the active one marked", () => {
    const html = render({ section: "men" });
    const left = html.slice(
      html.indexOf(`aria-label="${t.sectionsLabel}"`),
      html.indexOf("</ul>", html.indexOf(`aria-label="${t.sectionsLabel}"`)),
    );
    expect(
      [...left.matchAll(/data-left-item=""[^>]*>([^<]+)</g)].map((m) => m[1]),
    ).toEqual(["Жіноче", "Чоловіче", "Бренди", "Образи", "Події", "Новинки"]);
    expect(left).not.toContain("<svg");
    expect(html).toMatch(/data-gender="men"[^>]*aria-current="true"/);
    expect(html).not.toMatch(/data-gender="women"[^>]*aria-current/);
    expect(html).not.toContain("Сезон");
  });

  it("Бренди, Образи, Новинки are plain links to their pages, not panels", () => {
    const html = render();
    expect(hrefs(html, 'data-more="brands"')).toEqual([BRANDS_HREF]);
    expect(hrefs(html, 'data-more="looks"')).toEqual([LOOKS_HREF]);
    expect(hrefs(html, 'data-more="new"')).toEqual([NEW_HREF]);
    // ADR-0036: «Новинки» is the new arrivals page, not the catalogue sorted.
    expect(NEW_HREF).toBe("/categories?new=true");
    expect(BRANDS_HREF).toBe("/#brands");
  });

  it("Жіноче and Чоловіче switch the columns on hover and focus already", () => {
    const source = readFileSync(
      "src/shared/CatalogMenu/CatalogMenu.tsx",
      "utf8",
    );
    const button = source.slice(
      source.indexOf("className={styles.leftItem}"),
      source.indexOf(
        "{t.sections[gender]}",
        source.indexOf("className={styles.leftItem}"),
      ),
    );
    expect(button).toContain("onFocus={() => onGender(gender)}");
    expect(button).toMatch(/onPointerEnter=[\s\S]*onGender\(gender\)/);
    expect(button).not.toContain("setTimeout");
    const women = render({ section: "women" });
    const men = render({ section: "men" });
    expect(women).toMatch(/role="region" aria-label="Жіноче"/);
    expect(men).toMatch(/role="region" aria-label="Чоловіче"/);
    expect(dataValues(men, "data-group")).toEqual(["top", "bottom"]);
  });

  it("↑ / ↓ move round the left column, Home / End to its ends", () => {
    expect(indexAfterKey(0, 5, "ArrowDown")).toBe(1);
    expect(indexAfterKey(0, 5, "ArrowUp")).toBe(4);
    expect(indexAfterKey(4, 5, "ArrowDown")).toBe(0);
    expect(indexAfterKey(2, 5, "Home")).toBe(0);
    expect(indexAfterKey(2, 5, "End")).toBe(4);
    expect(indexAfterKey(2, 5, "x")).toBeNull();
  });

  it("under it «Свайпати жіноче →» (or «чоловіче»): a text link, no pill, no counter", () => {
    const women = render();
    expect(hrefs(women, "data-swipe")).toEqual(["/feed?gender=women"]);
    expect(text(women)).toMatch(
      /data-swipe=""[^>]*>Свайпати жіноче<span aria-hidden="true"> →<\/span><\/a>/,
    );
    expect(hrefs(render({ section: "men" }), "data-swipe")).toEqual([
      "/feed?gender=men",
    ]);
    expect(women).not.toContain(t.swipeCount(23));
  });
});

describe("laptop: four text columns", () => {
  const html = render();

  it("ВЕРХНІЙ ОДЯГ, ВЕРХ, НИЗ, СУКНІ: only those with things; suits in «Сукні», no «Для дому»", () => {
    expect(dataValues(html, "data-group")).toEqual(["outer", "top", "dresses"]);
    expect(html).toContain(">Сукні<");
    const dresses = html.slice(html.indexOf('data-group="dresses"'));
    expect(dresses).toContain('data-item="dresses"');
    expect(dresses).toContain('data-item="suits"');
    expect(html).not.toContain('data-item="home"');
  });

  it("each heading links to everything of its column (with the gender)", () => {
    expect(hrefs(html, 'data-group="dresses"')).toEqual([
      "/categories?gender=women&category=dresses&category=suits",
    ]);
    expect(html).toContain(`aria-label="${t.columnAllLabel("Сукні")}"`);
  });

  it("items: the category, or the category + word, with the gender", () => {
    expect(hrefs(html, 'data-item="dresses"')).toEqual([
      "/categories?gender=women&category=dresses",
    ]);
    expect(hrefs(html, 'data-item="coats"')).toEqual([
      `/search?gender=women&category=outerwear&q=${encodeURIComponent("пальт")}`,
    ]);
  });

  it("no «Популярне», no «Колір», no brand logos inside", () => {
    expect(html).not.toContain(t.popular);
    expect(html).not.toContain(">Колір<");
    expect(html).not.toContain("data-color");
    expect(html).not.toContain("data-popular");
    expect(html).not.toContain("data-brand");
  });

  it("while the categories load: a status line; on an error another", () => {
    const loading = render({ data: { categories: null } });
    expect(loading).toContain('role="status"');
    expect(loading).toContain(t.loading);
    expect(render({ data: { categories: null, failed: true } })).toContain(
      t.error,
    );
  });

  it("columns add up their groups; a missing count stays unknown", () => {
    const groups = shownGroups(new Set(["dresses", "suits"]), {
      dresses: 3,
      suits: 2,
    });
    expect(menuColumns(groups)).toMatchObject([
      { key: "dresses", count: 5, categories: ["dresses", "suits"] },
    ]);
    expect(menuColumns(shownGroups(new Set(["suits"]), null))).toMatchObject([
      { key: "dresses", count: null },
    ]);
    expect(menuColumns(shownGroups(new Set(["home"]), null))).toEqual([]);
  });
});

describe("«Образ тижня»", () => {
  it("laptop: the photo, «ОБРАЗ ТИЖНЯ», the title and «N речей від M брендів →»", () => {
    const html = text(render());
    expect(html).toContain('data-weekly="beige"');
    expect(html).toContain('data-layout="desktop"');
    expect(html).toContain('src="https://img.example/look.jpg"');
    expect(html).toContain(`>${t.weekly}<`);
    expect(html).toContain("Все в бежевому");
    expect(html).toContain("5 речей від 3 брендів");
    expect(hrefs(html, "data-weekly")).toEqual([
      "/feed?color=beige&color=milky&color=cream&color=sand",
    ]);
  });

  it("no look: no block", () => {
    expect(render({ data: { ...DATA, look: null } })).not.toContain(
      "data-weekly",
    );
  });

  it("changes every 3 days, the same for everyone (features/looks/rotation.ts)", () => {
    expect(WEEKLY_LOOK_DAYS).toBe(3);
    const card = (id: string, brand: string, colors: string[]): FeedCard =>
      ({
        id,
        name: "Сорочка",
        brandName: brand,
        priceUah: 1000,
        photoUrl: `https://img.example/${id}.jpg`,
        productUrl: "https://b.example",
        brandStoreCities: [],
        colors: colors.map((c) => ({ name: c, hex: null })),
      }) as FeedCard;
    const cards = [
      ...["1", "2", "3", "4"].map((id) => card(id, id, ["бежевий"])),
      ...["5", "6", "7", "8"].map((id) => card(id, id, ["чорний"])),
    ];
    const day = (n: number) =>
      new Date(Date.UTC(2027, 2, 1) + n * 86_400_000 + 3_600_000);
    const keys = Array.from(
      { length: 12 },
      (_, n) => weeklyLook(cards, day(n))?.theme.key,
    );
    // 2027-03-01 is day 20878 = 3 × 6959 + 1: n = 2, 3, 4 are one period, 5, 6, 7 the next.
    expect(keys[2]).toBe(keys[3]);
    expect(keys[3]).toBe(keys[4]);
    expect(keys[5]).toBe(keys[7]);
    // Never the same first look two periods in a row.
    expect(keys[4]).not.toBe(keys[5]);
    expect(keys[7]).not.toBe(keys[8]);
  });

  it("counts its things and brands; none without a look of ≥ 3 things", () => {
    const card = (id: string, brand: string, colors: string[]): FeedCard =>
      ({
        id,
        name: "Сорочка",
        brandName: brand,
        priceUah: 1000,
        photoUrl: `https://img.example/${id}.jpg`,
        productUrl: "https://b.example",
        brandStoreCities: [],
        colors: colors.map((c) => ({ name: c, hex: null })),
      }) as FeedCard;
    const cards = [
      card("1", "A", ["бежевий"]),
      card("2", "B", ["бежевий"]),
      card("3", "A", ["молочний"]),
    ];
    const date = new Date();
    expect(weeklyLook([], date)).toBeNull();
    expect(weeklyLook(cards.slice(0, 2), date, [LOOK_THEMES[1]!])).toBeNull();
    const beigeOnly = weeklyLook(cards, date, [LOOK_THEMES[1]!]);
    expect(beigeOnly).toMatchObject({ items: 3, brands: 2 });
    expect(cards.map((c) => c.photoUrl)).toContain(beigeOnly!.photo);
  });
});

describe("phone and tablet (< 1024px): a full-screen sheet", () => {
  const html = text(render({ desktop: false }));

  it("«Каталог» and ✕, a dialog; then the Жіноче / Чоловіче switch with aria-pressed", () => {
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toMatch(/<h2 id="[^"]+"[^>]*>Каталог<\/h2>/);
    expect(html).toContain(`aria-label="${t.close}"`);
    expect(html).toContain(`role="group" aria-label="${t.genderSwitch}"`);
    expect(html).toMatch(/data-gender="women"[^>]*>Жіноче/);
    expect(html).toMatch(/aria-pressed="true" data-gender="women"/);
    expect(html).toMatch(/aria-pressed="false" data-gender="men"/);
    expect(html).not.toContain("data-catalog-backdrop");
  });

  it("the accordion: Верхній одяг, Верх, Сукні й костюми — every row folded when it opens", () => {
    expect(dataValues(html, "data-summary")).toEqual([
      "outer",
      "top",
      "dresses",
    ]);
    expect(html).toContain("Сукні й костюми");
    const expanded = dataValues(html, "aria-expanded");
    // The first is the header's button (open); every row of the accordion folded.
    expect(expanded.slice(1)).toEqual(["false", "false", "false"]);
    expect(html.match(/class="[^"]*accBody[^"]*" hidden=""/g)).toHaveLength(3);
    for (const key of ["outer", "top", "dresses"]) {
      const controls = new RegExp(
        `aria-controls="([^"]+)" data-summary="${key}"`,
      ).exec(html)![1]!;
      expect(html).toContain(`id="${controls}"`);
    }
  });

  it("an open row starts with «Усе в …· N», then its subcategories", () => {
    expect(html).toContain(t.accordionAll("Сукні й костюми", 9));
    expect(html).toContain("Усе в «Сукні й костюми» · 9");
    expect(t.accordionAll("Верх", null)).toBe("Усе в «Верх»");
    expect(hrefs(html, 'data-item="suits"')).toEqual([
      "/categories?gender=women&category=suits",
    ]);
  });

  it("the accordion starts folded on every opening: its state lives in the sheet only", () => {
    const source = readFileSync(
      "src/shared/CatalogMenu/CatalogMenu.tsx",
      "utf8",
    );
    expect(source).toContain(
      "const [expanded, setExpanded] = useState<string | null>(null);",
    );
    // The sheet (and with it the accordion) exists only while the menu is open.
    expect(source).toContain("{open && !desktop && (");
    expect(render({ desktop: false, open: false })).not.toContain(
      "data-accordion",
    );
  });

  it("then Бренди, Образи, Події, Новинки with «→», the mini look, «Свайпати жіноче →» at the bottom", () => {
    expect(dataValues(html, "data-more")).toEqual([
      "brands",
      "looks",
      "events",
      "new",
    ]);
    expect(html).toMatch(/data-more="brands"[^>]*>Бренди<span[^>]*>→<\/span>/);
    expect(html).toContain('data-layout="mobile"');
    expect(html).toMatch(/Все в бежевому<span aria-hidden="true"> →<\/span>/);
    const foot = html.slice(html.indexOf("sheetFoot"));
    expect(foot).toContain("data-swipe");
    expect(hrefs(html, "data-swipe")).toEqual(["/feed?gender=women"]);
  });

  it("Чоловіче: the men's accordion and swipe", () => {
    const men = render({ desktop: false, section: "men" });
    expect(dataValues(men, "data-summary")).toEqual(["top", "bottom"]);
    expect(hrefs(men, "data-swipe")).toEqual(["/feed?gender=men"]);
  });
});

describe("links shared by both", () => {
  it("swipeHref, itemHref and lookHref", () => {
    expect(swipeHref(null)).toBe("/feed");
    expect(swipeHref(null, [], { newest: true })).toBe("/feed?new=true");
    expect(
      itemHref({ key: "skirts", category: "skirts" }, { newest: true }),
    ).toBe("/categories?category=skirts&new=true");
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
});

describe("«Свайпати новинки»: the feed deals the newest cards first", () => {
  const card = (
    id: string,
    publishedAt: string,
    extra: Partial<FeedCard> = {},
  ) =>
    ({
      id,
      name: id,
      brandName: "B",
      priceUah: 100,
      photoUrl: `https://cdn.example.com/${id}.jpg`,
      productUrl: `https://b.example/${id}`,
      publishedAt,
      ...extra,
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

  it("?new=true (ADR-0036): only the server's new cards, the newest FIRST publication first", () => {
    const day = 24 * 60 * 60 * 1000;
    const ago = (days: number) =>
      new Date(Date.now() - days * day).toISOString();
    const fresh = (id: string, days: number) =>
      card(id, ago(0), {
        isNew: days < 14,
        firstPublishedAt: ago(days),
        newUntil: ago(days - 14),
      });
    // Republished an hour ago, but first published a month ago: not new.
    const republished = card("republished", ago(1 / 24), {
      isNew: false,
      firstPublishedAt: ago(30),
    });
    const deck = newestDeck(
      [fresh("five", 5), republished, fresh("one", 1), fresh("ten", 10)],
      [],
      true,
    );
    expect(deck.map((entry) => entry.card.id)).toEqual(["one", "five", "ten"]);
  });

  it("the feed reads ?new=true (and an old ?sort=newest) for its deck", () => {
    const source = readFileSync("src/features/feed/FeedPage.tsx", "utf8");
    expect(source).toContain("isNewArrivalsView(stepSearch)");
    expect(source).toContain('chosenSortOf(stepSearch) === "newest"');
    expect(source).toMatch(
      /newestMode !== null\s*\?[\s\S]{0,200}?newestDeck\(\s*unviewed,/,
    );
    expect(source).toMatch(
      /newestMode !== null\s*\?\s*newestDeck\(rest, \[\], newestMode === "new"\)/,
    );
  });
});

describe("the look (CSS)", () => {
  const css = readFileSync(
    "src/shared/CatalogMenu/CatalogMenu.module.css",
    "utf8",
  );
  const desktop = css.slice(css.indexOf("@media (min-width: 1024px)"));
  const tokens = readFileSync("src/shared/tokens.css", "utf8");
  const themes = readFileSync("src/shared/themes.css", "utf8");

  it("the tokens: catalog bg, line and muted; dark and eye from their own", () => {
    expect(tokens).toContain("--color-catalog-bg: #f5f4f0;");
    expect(tokens).toContain("--color-catalog-line: #e6e4de;");
    expect(tokens).toContain("--catalog-muted: #8a867c;");
    expect(themes).toMatch(
      /\[data-theme="dark"\],\s*\[data-theme="eye"\] \{[^}]*--catalog-muted: var\(--color-text-muted\);/,
    );
    expect(css).toMatch(/--menu-muted: var\(--catalog-muted\);/);
    // «Свайпати» in the site's cherry (the banner's button).
    expect(css).toMatch(/--menu-accent: var\(--hero-cta-background\);/);
  });

  it("no white cards, frames or shadows inside; no pills", () => {
    expect(css).not.toContain("box-shadow");
    expect(css).not.toContain("--color-surface");
    expect(css).not.toContain("--radius-pill");
    expect(css).not.toContain("--color-gold-text");
    expect(css).toMatch(
      /\.menu \.swipeLink \{[^}]*color: var\(--menu-accent\);[^}]*font-weight: 500;/,
    );
  });

  it("laptop: the left column 180px with a thin line on its right; 4 columns between thin lines", () => {
    expect(desktop).toMatch(/grid-template-columns: 180px minmax\(0, 1fr\);/);
    expect(desktop).toMatch(/\.left \{[^}]*border-right: var\(--menu-line\);/);
    expect(desktop).toMatch(
      /\.columns \{[^}]*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/,
    );
    expect(desktop).toMatch(/\.column \{[^}]*border-left: var\(--menu-line\);/);
    expect(desktop).toMatch(
      /\.leftRule \{[^}]*border-top: var\(--menu-line\);/,
    );
    // Headings small, capitals, 0.08em, muted; items accent + thin underline on hover.
    expect(desktop).toMatch(
      /\.menu \.columnTitle \{[^}]*color: var\(--menu-muted\);[^}]*letter-spacing: 0\.08em;[^}]*text-transform: uppercase;/,
    );
    expect(css).toMatch(
      /\.menu \.itemLink:hover \{[^}]*color: var\(--menu-accent\);[^}]*text-decoration: underline;/,
    );
    // The active left item dark, the rest muted.
    expect(desktop).toMatch(
      /\.menu \.leftItem \{[^}]*color: var\(--menu-muted\);/,
    );
    expect(desktop).toMatch(
      /\.menu \.leftItem\[aria-current="true"\] \{[^}]*color: var\(--color-text\);/,
    );
  });

  it("laptop: «Образ тижня» a 16:9 photo with 8px corners", () => {
    expect(css).toMatch(/\.weeklyPhoto \{[^}]*border-radius: 8px;/);
    expect(desktop).toMatch(/aspect-ratio: 16 \/ 9;/);
  });

  it("phone: 100dvh, rows ≥ 44px with thin lines, the swipe fixed with the safe area", () => {
    expect(css).toMatch(/\.sheet \{[^}]*height: 100dvh;[^}]*overflow: hidden;/);
    expect(css).toMatch(/\.menu \.sheet \.accButton \{[^}]*min-height: 48px;/);
    expect(css).toMatch(/\.accRow \{[^}]*border-bottom: var\(--menu-line\);/);
    expect(css).toMatch(/\.accBody \{[^}]*border-left: var\(--menu-line\);/);
    expect(css).toMatch(
      /\.sheetFoot \{[^}]*env\(safe-area-inset-bottom, 0px\)/,
    );
    expect(tokens).toMatch(
      /--touch-target-min: (4[4-9]|[5-9]\d)px;|--touch-target-min: 40px;/,
    );
  });

  it("prefers-reduced-motion: no animations, no transitions", () => {
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{[^@]*\.sheet,\s*\.panel,\s*\.backdrop \{\s*animation: none;[^@]*\.accChevron \{\s*transition: none;/,
    );
  });

  it("the laptop button is cream at rest, cherry under the mouse and while open; the panel only tokens, no raw hex colours", () => {
    expect(css).toMatch(
      /\.menu \.trigger \{[^}]*color: var\(--header-link-color\);/,
    );
    // At rest: transparent, the 1.5px frame, the hanger and the word cream.
    expect(desktop).toMatch(
      /\.menu \.trigger \{[^}]*border: var\(--header-catalog-border-width\) solid var\(--header-on\);[^}]*background-color: transparent;[^}]*color: var\(--header-on\);/,
    );
    // Hover and open: cherry, the frame the same cherry (the size stays), the word cream.
    expect(desktop).toMatch(
      /\.menu \.trigger:hover:not\(:disabled\),\s*\.menu \.trigger\[aria-expanded="true"\] \{\s*border: var\(--header-catalog-border-width\) solid var\(--color-cherry\);\s*background-color: var\(--color-cherry\);\s*color: var\(--header-on\);/,
    );
    // ~150ms on the colours, none with reduced motion.
    expect(css).toMatch(
      /\.menu \.trigger \{[^}]*transition:\s*color var\(--transition-fast\),\s*background-color var\(--transition-fast\),\s*border-color var\(--transition-fast\);/,
    );
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{[^@]*\.menu \.trigger,[^{]*\{\s*transition: none;/,
    );
    // Keyboard: a cream ring.
    expect(desktop).toMatch(
      /\.menu \.trigger:focus-visible \{\s*outline: var\(--focus-ring-width\) solid var\(--header-on\);/,
    );
    expect(desktop).not.toContain("--color-gold");
    const tokens = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokens).toContain("--header-on: #f2e9d8;");
    expect(tokens).toContain("--header-catalog-border-width: 1.5px;");
    expect(css).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });

  it("keyboard rings on every link and button inside", () => {
    expect(css).toMatch(
      /\.menu \.panel a:focus-visible,[^{]*\.menu \.sheet button:focus-visible \{[^}]*outline: var\(--focus-ring-width\) solid/,
    );
  });
});
