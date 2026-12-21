import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { Link, MemoryRouter } from "react-router";
import { swipeHrefForBrand } from "../../shared/CatalogMenu/catalogMenuRules";
import { catalogTexts } from "../../shared/messages";
import { catalogTexts as enCatalogTexts } from "../../shared/messages.en";
import { brandFeedOf } from "../feed/FeedPage";
import { countActiveFilters, parseFilters } from "./catalog";
import { describe, expect, it, vi } from "vitest";
import type { BrandSummary, LogoBackground } from "../../api/types";
import {
  BrandBannerSlideView,
  HERO_PHOTO_CARDS,
  cardPhotos,
  coverWidth,
  shownWidth,
  longestWord,
  withoutFailed,
} from "./BrandBannerSlide";
import {
  brandBannerSlides,
  collectionsByKey,
  contrastRatio,
  heroChoicesByKey,
  largestPhotoUrl,
  ownHero,
  photoCandidates,
  photosBySize,
  photoTooSmall,
  slideColors,
  textOn,
  type BrandBannerSlide,
} from "./brandBanner";

type AnyProps = Record<string, unknown> & { children?: ReactNode };

function elements(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<AnyProps>(node)) return [];
  const own = [node, ...elements(node.props.children)];
  // Function components without hooks are expanded, so their links are found too.
  if (typeof node.type === "function") {
    const render = node.type as (props: AnyProps) => ReactNode;
    return [...own, ...elements(render(node.props))];
  }
  return own;
}

const slide = (over: Partial<BrandBannerSlide> = {}): BrandBannerSlide => ({
  key: "lucky humanoid",
  label: "Lucky Humanoid",
  count: 2,
  background: "#3f4234",
  foreground: "var(--color-fixed-white)",
  photos: [],
  collection: null,
  eagerPhoto: false,
  own: null,
  ...over,
});

const PHOTOS = [
  "https://cdn.example/hero.jpg",
  "https://cdn.example/1.jpg",
  "https://cdn.example/2.jpg",
];

const imgs = (html: string) => html.match(/<img[^>]*>/g) ?? [];

const render = (node: ReactNode) =>
  renderToString(<MemoryRouter>{node}</MemoryRouter>);

const css = () =>
  readFileSync("src/features/catalog/BrandBannerSlide.module.css", "utf8");

/** The rules of the wide slide: everything inside @container (min-width: 560px). */
const wideCss = () =>
  css().slice(css().indexOf("@container (min-width: 560px)"));

describe("a brand's slide (BrandBannerSlide)", () => {
  it("the big name, «СВАЙПАТИ» → the feed of only this brand and «Усі речі бренду →» → its page", () => {
    const scrollTo = vi.fn();
    vi.stubGlobal("window", { scrollTo });
    const tree = BrandBannerSlideView({ slide: slide() });
    const name = elements(tree).find((element) => element.type === "h2");
    expect(name?.props.children).toBe("Lucky Humanoid");
    const links = elements(tree).filter((element) => element.type === Link);
    expect(links).toHaveLength(2);
    const [swipe, all] = links;
    // «СВАЙПАТИ»: the swipe icon, the word; the feed with ?brand=<key>.
    expect(swipe?.props.to).toBe("/feed?brand=lucky+humanoid");
    expect(swipe?.props["aria-label"]).toBe(
      "Свайпати речі бренду Lucky Humanoid",
    );
    const swipeHtml = render(swipe as ReactElement);
    expect(swipeHtml).toContain("<svg");
    expect(swipeHtml).toContain("Свайпати");
    // «Усі речі бренду →»: where «Переглянути» went, scrolling up.
    expect(all?.props.to).toBe("/?brand=lucky+humanoid");
    expect(all?.props["aria-label"]).toBe(
      "Усі речі бренду Lucky Humanoid, 2 товари",
    );
    expect(render(all as ReactElement)).toMatch(
      /Усі речі бренду<span aria-hidden="true">→<\/span>/,
    );
    (all?.props.onClick as () => void)();
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
    vi.unstubAllGlobals();
    // «Переглянути» is gone from both languages.
    expect(catalogTexts).not.toHaveProperty("brandBannerCta");
    expect(enCatalogTexts.brandBannerSwipe).toBe("Swipe");
    expect(enCatalogTexts.brandBannerAll).toBe("All items of the brand");
  });

  it("the two actions in one row (the link under the button when it does not fit); the link cream on the cherry panel", () => {
    expect(css()).toMatch(
      /\.actions \{\s*display: flex;\s*flex-wrap: wrap;\s*align-items: center;/,
    );
    expect(css()).toMatch(
      /\.slide\[data-photo\] \.allLink,[^{]*\{\s*color: var\(--header-on\);/,
    );
    expect(css()).toMatch(
      /\.allLink,\s*\.allLink:visited \{[^}]*text-decoration: underline;/,
    );
  });

  it("swipeHrefForBrand: the feed's own brand filter («Фільтри · 1», one brand)", () => {
    const href = swipeHrefForBrand("andre tan");
    expect(href).toBe("/feed?brand=andre+tan");
    const filters = parseFilters(
      new URL(href, "https://fulla.test").searchParams,
    );
    expect(filters.brands).toEqual(["andre tan"]);
    expect(countActiveFilters(filters)).toBe(1);
    expect(brandFeedOf(filters.brands)).toBe("andre tan");
  });

  it("two photo cards beside the cherry panel: two different photos, the first with «{Бренд} — фото колекції»; no blur, no shade, no logo", () => {
    const html = render(
      <BrandBannerSlideView slide={slide({ photos: PHOTOS })} />,
    );
    expect(html).toMatch(/_slide_[^"]*" data-photo=""/);
    expect(html).toContain('data-cards="2"');
    expect(html.match(/_card_/g)).toHaveLength(HERO_PHOTO_CARDS);
    const shown = imgs(html);
    expect(shown).toHaveLength(2);
    expect(shown[0]).toMatch(
      /_photo_[^>]*src="https:\/\/cdn.example\/hero.jpg"[^>]*alt="Lucky Humanoid — фото колекції"/,
    );
    // The second card: the next photo, the same collection: not announced twice.
    expect(shown[1]).toMatch(
      /_photo_[^>]*src="https:\/\/cdn.example\/1.jpg"[^>]*alt=""[^>]*aria-hidden="true"/,
    );
    // A warm veil in each card.
    expect(html.match(/_photoWarm_/g)).toHaveLength(2);
    for (const gone of [
      "_photoBlur_",
      "_shade_",
      "_logo_",
      "_monogram_",
      "_productPhoto",
      "_media",
    ])
      expect(html).not.toContain(gone);
  });

  it("cardPhotos: the first two DIFFERENT photos, in order; the same photo is never shown twice", () => {
    const [a, b, c] = PHOTOS as [string, string, string];
    expect(cardPhotos([a, b, c])).toEqual([a, b]);
    expect(cardPhotos([a, a, b, c])).toEqual([a, b]);
    expect(cardPhotos([a, a])).toEqual([a]);
    expect(cardPhotos([])).toEqual([]);
    const twice = render(
      <BrandBannerSlideView slide={slide({ photos: [a, a] })} />,
    );
    expect(imgs(twice)).toHaveLength(1);
  });

  it("one photo only: one card of the same size, in the middle (never stretched)", () => {
    const html = render(
      <BrandBannerSlideView slide={slide({ photos: [PHOTOS[0]!] })} />,
    );
    expect(html).toContain('data-cards="1"');
    expect(html.match(/_card_/g)).toHaveLength(1);
    expect(imgs(html)).toHaveLength(1);
    // The card's width never depends on how many there are: two would fit side by side.
    expect(css()).toMatch(
      /\.card \{[^}]*width: min\(\s*calc\(\(100cqw - var\(--cards-gap\)\) \/ 2\),\s*calc\(100cqh \* 3 \/ 4\)\s*\);[^}]*aspect-ratio: 3 \/ 4;/,
    );
    expect(css()).toMatch(
      /\.photoArea \{[^}]*display: flex;[^}]*align-items: center;[^}]*justify-content: center;/,
    );
  });

  it("lazy, except the photo of the first brand slide", () => {
    expect(
      imgs(
        render(<BrandBannerSlideView slide={slide({ photos: PHOTOS })} />),
      )[0],
    ).toContain('loading="lazy"');
    expect(
      imgs(
        render(
          <BrandBannerSlideView
            slide={slide({ photos: PHOTOS, eagerPhoto: true })}
          />,
        ),
      )[0],
    ).not.toContain("loading=");
  });

  it("a photo that fails gives way to the next; all failed: the brand's colour with the name", () => {
    const onImageError = vi.fn();
    const tree = BrandBannerSlideView({
      slide: slide({ photos: PHOTOS }),
      onImageError,
    });
    const img = elements(tree).find(
      (element) => element.type === "img" && element.props.onError,
    );
    (img?.props.onError as () => void)();
    expect(onImageError).toHaveBeenCalledWith("https://cdn.example/hero.jpg");

    const full = slide({ photos: PHOTOS });
    const afterOne = render(
      <BrandBannerSlideView
        slide={withoutFailed(full, new Set(["https://cdn.example/hero.jpg"]))}
      />,
    );
    // The next photo takes the failed one's card: still two different photos.
    const after = imgs(afterOne);
    expect(after).toHaveLength(2);
    expect(after[0]).toContain('src="https://cdn.example/1.jpg"');
    expect(after[1]).toContain('src="https://cdn.example/2.jpg"');

    const afterAll = render(
      <BrandBannerSlideView slide={withoutFailed(full, new Set(PHOTOS))} />,
    );
    expect(afterAll).not.toContain("<img");
    expect(afterAll).not.toContain("data-photo");
    expect(afterAll).not.toContain("_shade_");
    expect(afterAll).toMatch(/<h2[^>]*>Lucky Humanoid<\/h2>/);
  });

  it("without a photo: the brand's colours, the text and button by contrast", () => {
    const html = render(<BrandBannerSlideView slide={slide()} />);
    expect(html).toContain(
      'style="--banner-bg:#3f4234;--banner-fg:var(--color-fixed-white)"',
    );
    expect(html).not.toContain("<img");
    expect(css()).toMatch(
      /\.slide \{[^}]*--slide-fg: var\(--banner-fg\);\s*--slide-fg-inverse: var\(--banner-bg\);/,
    );
    // On a photo: white, whatever the brand's colours.
    expect(css()).toMatch(
      /\.slide\[data-photo\] \{\s*--slide-fg: var\(--color-fixed-white\);\s*--slide-fg-inverse: var\(--color-fixed-black\);/,
    );
  });

  it("the name is sized by its longest word, so a word is never split between letters", () => {
    expect(longestWord("Mamakazala")).toBe(10);
    expect(longestWord("Gunia Project")).toBe(7);
    expect(render(<BrandBannerSlideView slide={slide()} />)).toMatch(
      /<h2[^>]*_name_[^>]*style="--name-longest:8">Lucky Humanoid<\/h2>/,
    );
    const name = /\n\.name \{([^}]*)\}/.exec(css())?.[1] ?? "";
    expect(name).toContain("text-transform: uppercase;");
    expect(name).toContain("font-family: var(--font-heading);");
    expect(name).toContain("overflow-wrap: normal;");
    expect(name).toContain("word-break: keep-all;");
    expect(name).toContain("hyphens: none;");
    expect(name).not.toContain("break-word");
    // ≤ 56px on a phone, ≤ 120px on a wide slide, smaller for a long word.
    expect(name).toMatch(
      /font-size: min\(\s*56px,\s*calc\(var\(--text-width\) \/ \(var\(--name-longest, 8\) \* 1\.05\)\)\s*\);/,
    );
    expect(wideCss()).toMatch(
      /\.name \{\s*font-size: min\(\s*120px,\s*calc\(var\(--text-width\) \/ \(var\(--name-longest, 8\) \* 1\.05\)\)\s*\);/,
    );
  });

  it("the collection on one line, only when the brand has one", () => {
    expect(render(<BrandBannerSlideView slide={slide()} />)).not.toContain(
      "_collection_",
    );
    expect(
      render(<BrandBannerSlideView slide={slide({ collection: "SIL'" })} />),
    ).toMatch(/<p class="[^"]*_collection_[^"]*">SIL&#x27;<\/p>/);
    expect(css()).toMatch(/\.collection \{[^}]*white-space: nowrap;/);
  });

  it("the look: a cherry panel on the left, two photo cards on a flat cream in all the rest (above the strip on a phone)", () => {
    // The photo covers its rounded card, center 20%: faces kept in.
    const photo = /\n\.photo \{([^}]*)\}/.exec(css())?.[1] ?? "";
    expect(photo).toContain("object-fit: cover;");
    expect(photo).toContain("object-position: center 20%;");
    const card = /\n\.card \{([^}]*)\}/.exec(css())?.[1] ?? "";
    expect(card).toContain("border-radius: 10px;");
    expect(card).toContain("overflow: hidden;");
    expect(card).toContain("box-shadow: 0 1px 3px rgb(0 0 0 / 0.08);");
    expect(card).not.toContain("border:");
    // No blurred copy, no glow.
    expect(css()).not.toMatch(/photoBlur|blur\(|radial-gradient/);
    // The gaps: 10px / 8px on a phone, ~3% of the area / 14px on a wide slide.
    expect(css()).toMatch(
      /\.photoArea \{\s*--cards-pad: 10px;\s*--cards-gap: 8px;/,
    );
    expect(wideCss()).toMatch(
      /\.photoArea \{\s*--cards-pad: calc\(\(100cqw - var\(--panel-width\)\) \* 0\.03\);\s*--cards-gap: 14px;/,
    );
    // Cards under 120px: only the first.
    expect(css()).toMatch(
      /@container \(max-width: 247px\) or \(max-height: 159px\) \{\s*\.card \+ \.card \{\s*display: none;/,
    );
    expect(css()).toMatch(
      /\.slide\[data-photo\] \{[^}]*--panel-width: 42cqw;[^}]*grid-template-rows: minmax\(0, 3fr\) minmax\(max-content, 2fr\);[^}]*background-color: var\(--hero-photo-bg\);/,
    );
    expect(css()).toMatch(
      /\.slide\[data-photo\] \.inner \{[^}]*background-color: var\(--hero-panel-bg\);/,
    );
    // No shade and no text shadow any more.
    expect(css()).not.toMatch(/\.shade|text-shadow|linear-gradient/);
    // Wide: the panel on the left at full height, the name sized for the panel's width; the
    // photo in the rest. The text vertically centred, ~8% from the left (right of «‹»).
    expect(wideCss()).toMatch(
      /\.slide\[data-photo\] \.inner \{[^}]*position: absolute;[^}]*left: 0;[^}]*width: var\(--panel-width\);[^}]*--text-width: calc\(\s*var\(--panel-width\) - var\(--text-left\) - var\(--space-4\)\s*\);/,
    );
    expect(wideCss()).toMatch(
      /\.photoArea \{[^}]*position: absolute;[^}]*top: 0;[^}]*left: var\(--panel-width\);[^}]*width: calc\(100% - var\(--panel-width\)\);[^}]*height: 100%;/,
    );
    expect(css()).toMatch(/\.inner \{[^}]*align-items: flex-end;/);
    expect(wideCss()).toMatch(
      /\.inner \{\s*--text-left: max\(8cqw, var\(--hero-arrow-clearance, 0px\)\);[^}]*align-items: center;/,
    );
    // The colours are tokens: the panel cherry, the ground light warm (a little darker in the
    // dark and «Для очей» themes).
    const tokens = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokens).toContain("--hero-panel-bg: var(--hero-cta-background);");
    // The cream of the hedgehog's slide (#f2e9d8).
    expect(tokens).toContain("--hero-photo-bg: var(--hero-hedgehog-bg);");
    expect(tokens).toContain("--hero-hedgehog-bg: #f2e9d8;");
    expect(readFileSync("src/shared/themes.css", "utf8")).toContain(
      "--hero-photo-bg: #e6dfd7;",
    );
  });

  it("«ПЕРЕГЛЯНУТИ»: the cherry button without a photo; light with cherry text on the panel, white on hover", () => {
    const cta = /\.cta,\s*\.cta:visited \{([^}]*)\}/.exec(css())?.[1] ?? "";
    expect(cta).toContain("border: 2px solid var(--hero-cta-background);");
    expect(cta).toContain("border-radius: var(--hero-cta-radius);");
    expect(cta).toContain("background-color: var(--hero-cta-background);");
    expect(cta).toContain("color: var(--hero-cta-text);");
    expect(cta).toContain("text-transform: uppercase;");
    expect(css()).toMatch(
      /\.cta:hover \{\s*border-color: var\(--hero-cta-background-hover\);\s*background-color: var\(--hero-cta-background-hover\);\s*color: var\(--hero-cta-text\);/,
    );
    expect(css()).toMatch(
      /\.slide\[data-photo\] \.cta,\s*\.slide\[data-photo\] \.cta:visited \{\s*border: none;\s*background-color: var\(--hero-panel-cta-bg\);\s*color: var\(--hero-panel-cta-fg\);/,
    );
    expect(css()).toMatch(
      /\.slide\[data-photo\] \.cta:hover \{\s*background-color: var\(--hero-panel-cta-hover-bg\);/,
    );
    const tokens = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokens).toContain("--hero-panel-cta-bg: #f1ece6;");
    expect(tokens).toContain(
      "--hero-panel-cta-fg: var(--hero-cta-background);",
    );
    expect(tokens).toContain("--hero-panel-cta-hover-bg: #ffffff;");
  });
});

describe("the slide's colours (the same data as the brand's tile)", () => {
  it("logoBackground #rrggbb: that colour, the text by contrast", () => {
    expect(slideColors("gepur", "https://x/logo.png", "#ffcfd6")).toEqual({
      background: "#ffcfd6",
      foreground: "var(--color-fixed-black)",
    });
    expect(slideColors("mamakazala", "https://x/logo.png", "#020106")).toEqual({
      background: "#020106",
      foreground: "var(--color-fixed-white)",
    });
  });

  it("dark: the dark logo area colour with white text; light or none: white with black", () => {
    expect(slideColors("всі. свої", "https://x/l.svg", "dark")).toEqual({
      background: "var(--brand-logo-dark-bg)",
      foreground: "var(--color-fixed-white)",
    });
    for (const background of ["light", undefined] as const)
      expect(slideColors("gunia", "https://x/l.svg", background)).toEqual({
        background: "var(--color-logo-plate)",
        foreground: "var(--color-fixed-black)",
      });
  });

  it("no logo: the monogram's colour pair from tokens.css", () => {
    const colors = slideColors("bevza (demo)", null, undefined);
    expect(colors.background).toMatch(/^var\(--monogram-[a-z-]+-bg\)$/);
    expect(colors.foreground).toBe(colors.background.replace("-bg)", "-fg)"));
  });

  it("the text always reaches 4.5:1", () => {
    for (let value = 0; value <= 0xffffff; value += 0x0f0f0f) {
      const hex = `#${value.toString(16).padStart(6, "0")}` as const;
      expect(contrastRatio(hex, textOn(hex))).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 5);
    // A mid grey: the site's black (#0d0d0d) stays under 4.5:1, so pure black.
    expect(textOn("#777777")).toBe("#000000");
    expect(textOn("#ffcfd6")).toBe("#0d0d0d");
    expect(textOn("#3f4234")).toBe("#ffffff");
  });

  it("a value that is not #rrggbb never reaches the style", () => {
    const colors = slideColors(
      "bad",
      "https://x/l.png",
      "#fff;background:url(x)" as LogoBackground,
    );
    expect(colors.background).toBe("var(--color-logo-plate)");
  });

  it("brandBannerSlides: one slide per brand, with its photos, colour and collection", () => {
    const slides = brandBannerSlides(
      [
        {
          key: "всі. свої",
          label: "Всі. Свої",
          count: 3,
          photos: ["https://vsisvoi.ua/1.jpg", "https://vsisvoi.ua/2.jpg"],
        },
        { key: "mint", label: "Mint", count: 1, photos: [] },
      ],
      new Map([["всі. свої", "https://vsisvoi.ua/logo.svg"]]),
      new Map<string, LogoBackground>([["всі. свої", "dark"]]),
      new Map([["всі. свої", "SIL'"]]),
      new Map([
        [
          "всі. свої",
          { layout: "wide" as const, photos: ["https://vsisvoi.ua/hero.jpg"] },
        ],
      ]),
    );
    expect(slides).toHaveLength(2);
    expect(slides[0]).toEqual({
      key: "всі. свої",
      label: "Всі. Свої",
      count: 3,
      background: "var(--brand-logo-dark-bg)",
      foreground: "var(--color-fixed-white)",
      // AUTO's photos (the fallback) never include the brand's own.
      photos: ["https://vsisvoi.ua/1.jpg", "https://vsisvoi.ua/2.jpg"],
      collection: "SIL'",
      eagerPhoto: false,
      own: { layout: "wide", photos: ["https://vsisvoi.ua/hero.jpg"] },
    });
    expect(slides[1]).toMatchObject({
      photos: [],
      collection: null,
      own: null,
    });
    expect(slides[1]!.background).toMatch(/^var\(--monogram-/);
  });

  it("photoCandidates: the banner photo first, then the card photos; safe URLs only, each once", () => {
    expect(
      photoCandidates("https://a.example/hero.jpg", [
        "https://a.example/1.jpg",
        "https://a.example/hero.jpg",
        "javascript:alert(1)",
        " ",
        "/api/images/7",
      ]),
    ).toEqual([
      "https://a.example/hero.jpg",
      "https://a.example/1.jpg",
      "/api/images/7",
    ]);
    expect(photoCandidates(undefined, [])).toEqual([]);
  });
});

describe("optional fields of GET /api/brands", () => {
  const summary = (key: string, over: Partial<BrandSummary>): BrandSummary => ({
    key,
    name: key.toUpperCase(),
    logoUrl: null,
    productCount: 1,
    ...over,
  });

  it("collectionsByKey: only non-empty collections", () => {
    expect([
      ...collectionsByKey([
        summary("a", { campaignCollection: "  Осінь  " }),
        summary("b", { campaignCollection: " " }),
        summary("c", { campaignCollection: null }),
        summary("d", {}),
      ]),
    ]).toEqual([["a", "Осінь"]]);
  });

  it("heroChoicesByKey: WIDE with one safe photo, PAIR with two different ones; else AUTO", () => {
    const wide = "https://a.example/wide.jpg";
    const left = "/api/images/0b8a3c1e-1111-4a4a-9b9b-000000000001";
    const right = "https://c.example/right.jpg";
    expect([
      ...heroChoicesByKey([
        summary("a", { heroMode: "WIDE", heroPhotoUrls: [wide] }),
        summary("b", { heroMode: "PAIR", heroPhotoUrls: [left, right] }),
        summary("c", { heroMode: "PAIR", heroPhotoUrls: [right] }),
        summary("d", {
          heroMode: "WIDE",
          heroPhotoUrls: ["javascript:alert(1)"],
        }),
        summary("e", { heroMode: "AUTO", heroPhotoUrls: [] }),
        summary("f", { heroPhotoUrl: wide }),
        summary("g", { heroMode: "PAIR", heroPhotoUrls: [right, right] }),
      ]),
    ]).toEqual([
      ["a", { layout: "wide", photos: [wide] }],
      ["b", { layout: "pair", photos: [left, right] }],
    ]);
    expect(ownHero("WIDE", ["http://plain.example/x.jpg"])).toBeNull();
    expect(ownHero(undefined, [wide])).toBeNull();
  });
});

describe("the banner's photos: the largest version, sharp enough, the faces kept in", () => {
  it("Shopify: the size and crop in the name and the query come off", () => {
    const base =
      "https://cdn.shopify.com/s/files/1/0663/1843/4382/files/VT-003";
    expect(largestPhotoUrl(`${base}_400x.jpg?v=17`)).toBe(`${base}.jpg?v=17`);
    expect(largestPhotoUrl(`${base}_400x600.jpg`)).toBe(`${base}.jpg`);
    expect(largestPhotoUrl(`${base}_x600@2x.png`)).toBe(`${base}.png`);
    expect(largestPhotoUrl(`${base}_400x_crop_center.webp`)).toBe(
      `${base}.webp`,
    );
    expect(
      largestPhotoUrl(`${base}.jpg?v=17&width=400&height=600&crop=center`),
    ).toBe(`${base}.jpg?v=17`);
    // A shop's own domain (/cdn/shop/) too.
    expect(
      largestPhotoUrl("https://gunia.com/cdn/shop/files/a_800x.jpg?width=300"),
    ).toBe("https://gunia.com/cdn/shop/files/a.jpg");
    // The originals as they come from the feed stay.
    expect(largestPhotoUrl(`${base}_0.jpg?v=1787581343`)).toBe(
      `${base}_0.jpg?v=1787581343`,
    );
  });

  it("WordPress: -300x400 comes off; -scaled (its big version) stays", () => {
    const up = "https://mamakazala.com.ua/wp-content/uploads/2024/07";
    expect(largestPhotoUrl(`${up}/N8A0025-300x400.jpg`)).toBe(
      `${up}/N8A0025.jpg`,
    );
    expect(largestPhotoUrl(`${up}/N8A0025-scaled.jpg`)).toBe(
      `${up}/N8A0025-scaled.jpg`,
    );
    expect(largestPhotoUrl(`${up}/photo_5440660530017719281_y.jpg`)).toBe(
      `${up}/photo_5440660530017719281_y.jpg`,
    );
  });

  it("no larger version known: the address as it is (Gepur, Andre Tan, the rest, a broken one)", () => {
    for (const url of [
      "https://img.gepur.com/products/50000/45516/simple/537/45516_1_1.jpg?1774285960",
      "https://andretan.ua/files/products/40207PO_black_1.1024x1150.jpg",
      "https://onebyone.ua/image/catalog/00000035098/1744183206_onebyone_sale_539.jpg",
      "https://media2.vsisvoi.ua/uploads/catalog/products/2025/09/26/663295/gallery/663295_6b1.jpg",
      "https://cher17.fra1.cdn.digitaloceanspaces.com/public/products/media/30664/2-22.jpg",
      "not a url",
    ]) {
      expect(largestPhotoUrl(url)).toBe(url);
    }
  });

  it("only the banner's photos are rewritten, each once", () => {
    const shop = "https://cdn.shopify.com/s/files/1/a";
    expect(
      photoCandidates(undefined, [`${shop}_400x.jpg`, `${shop}.jpg`]),
    ).toEqual([`${shop}.jpg`]);
  });

  it("too small: under the area × density (at most 2) × 0.6", () => {
    expect(photoTooSmall(358, 671, 2)).toBe(true); // 358 < 805
    expect(photoTooSmall(900, 671, 2)).toBe(false);
    expect(photoTooSmall(766, 671, 3)).toBe(true); // density capped at 2
    expect(photoTooSmall(500, 671, 1)).toBe(false); // 500 ≥ 402
    // Not laid out yet (0 wide): never too small.
    expect(photoTooSmall(358, 0, 2)).toBe(false);
  });

  it("a too small photo goes to the end; all too small: the largest of them, no circle", () => {
    const [a, b, c] = ["a.jpg", "b.jpg", "c.jpg"];
    expect(photosBySize([a, b, c], new Map())).toEqual([a, b, c]);
    expect(photosBySize([a, b, c], new Map([[a, 300]]))).toEqual([b, c, a]);
    const allSmall = new Map([
      [a, 300],
      [b, 500],
      [c, 400],
    ]);
    expect(photosBySize([a, b, c], allSmall)).toEqual([b, c, a]);
    // Again with the same map: the same order, so the largest stays on screen.
    expect(photosBySize(photosBySize([a, b, c], allSmall), allSmall)).toEqual([
      b,
      c,
      a,
    ]);
  });

  it("a warm cream veil over the photo only (multiply), weaker in the dark themes", () => {
    const withPhoto = renderToString(
      <MemoryRouter>
        <BrandBannerSlideView
          slide={
            brandBannerSlides(
              [
                {
                  key: "gepur",
                  label: "Gepur",
                  count: 3,
                  photos: ["https://x.ua/a.jpg"],
                },
              ],
              new Map(),
              new Map(),
              new Map(),
              new Map(),
            )[0]!
          }
        />
      </MemoryRouter>,
    );
    expect(withPhoto).toMatch(/class="[^"]*photoWarm[^"]*" aria-hidden="true"/);
    const without = renderToString(
      <MemoryRouter>
        <BrandBannerSlideView
          slide={
            brandBannerSlides(
              [{ key: "gepur", label: "Gepur", count: 3, photos: [] }],
              new Map(),
              new Map(),
              new Map(),
              new Map(),
            )[0]!
          }
        />
      </MemoryRouter>,
    );
    expect(without).not.toContain("photoWarm");
    const css = readFileSync(
      "src/features/catalog/BrandBannerSlide.module.css",
      "utf8",
    );
    expect(css).toMatch(
      /\.photoWarm \{[^}]*background-color: var\(--hero-photo-warm\);[^}]*mix-blend-mode: multiply;[^}]*opacity: var\(--hero-photo-warm-opacity\);[^}]*pointer-events: none;/,
    );
    const tokens = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokens).toContain("--hero-photo-warm: #f2e9d8;");
    expect(tokens).toContain("--hero-photo-warm-opacity: 0.7;");
    expect(readFileSync("src/shared/themes.css", "utf8")).toContain(
      "--hero-photo-warm-opacity: 0.3;",
    );
  });
});

describe("a card photo's width on screen (for the sharpness check)", () => {
  it("cover: the card's width, or more for a wide photo", () => {
    const card = { clientWidth: 300, clientHeight: 400 };
    expect(
      coverWidth({ ...card, naturalWidth: 900, naturalHeight: 1200 }),
    ).toBe(300);
    expect(
      coverWidth({ ...card, naturalWidth: 1500, naturalHeight: 1000 }),
    ).toBe(600);
    expect(coverWidth({ ...card, naturalWidth: 0, naturalHeight: 0 })).toBe(
      300,
    );
  });
});

describe("the whole photo's width on screen (for the sharpness check)", () => {
  it("a tall photo in a wide area: its height decides; a wide one: the area's width", () => {
    const area = { clientWidth: 671, clientHeight: 478 };
    expect(
      shownWidth({ ...area, naturalWidth: 358, naturalHeight: 537 }),
    ).toBeCloseTo(318.7, 1);
    expect(
      shownWidth({ ...area, naturalWidth: 3000, naturalHeight: 1000 }),
    ).toBe(671);
    expect(shownWidth({ ...area, naturalWidth: 0, naturalHeight: 0 })).toBe(
      671,
    );
  });
});

describe("ADR-0032: the brand's own hero photos (WIDE / PAIR), and AUTO as the fallback", () => {
  const WIDE = "https://cdn.example/brand-wide.jpg";
  const LEFT = "https://cdn.example/brand-left.jpg";
  const RIGHT = "/api/images/0b8a3c1e-1111-4a4a-9b9b-000000000002";

  it("WIDE: one photo over the whole photo part, no cards, no warm veil", () => {
    const html = render(
      <BrandBannerSlideView
        slide={slide({
          photos: PHOTOS,
          own: { layout: "wide", photos: [WIDE] },
        })}
      />,
    );
    expect(html).toContain('data-hero-mode="wide"');
    expect(html).toContain('data-layout="wide"');
    const shown = imgs(html);
    expect(shown).toHaveLength(1);
    expect(shown[0]).toContain(`src="${WIDE}"`);
    expect(shown[0]).toMatch(/class="[^"]*widePhoto/);
    expect(html).not.toContain("photoWarm");
    expect(html).not.toContain("data-cards");
  });

  it("PAIR: the two cards with the brand's photos in its order, true colours", () => {
    const html = render(
      <BrandBannerSlideView
        slide={slide({
          photos: PHOTOS,
          own: { layout: "pair", photos: [LEFT, RIGHT] },
        })}
      />,
    );
    expect(html).toContain('data-hero-mode="pair"');
    expect(html).toContain('data-cards="2"');
    const shown = imgs(html);
    expect(shown).toHaveLength(2);
    expect(shown[0]).toContain(`src="${LEFT}"`);
    expect(shown[1]).toContain(`src="${RIGHT}"`);
    expect(shown[0]).toMatch(/class="[^"]*photoTrue/);
    expect(html).not.toContain("photoWarm");
  });

  it("AUTO keeps the warm veil and its two card photos", () => {
    const html = render(
      <BrandBannerSlideView slide={slide({ photos: PHOTOS })} />,
    );
    expect(html).toContain('data-hero-mode="auto"');
    expect(html).toContain("photoWarm");
    expect(html).not.toContain("photoTrue");
  });

  it("a brand photo that fails to load: the slide falls back to AUTO, never empty", () => {
    for (const own of [
      { layout: "wide" as const, photos: [WIDE] },
      { layout: "pair" as const, photos: [LEFT, RIGHT] },
    ]) {
      const full = slide({ photos: PHOTOS, own });
      const failed = withoutFailed(full, new Set([own.photos.at(-1)!]));
      expect(failed.own).toBeNull();
      const html = render(<BrandBannerSlideView slide={failed} />);
      expect(html).toContain('data-hero-mode="auto"');
      const shown = imgs(html);
      expect(shown).toHaveLength(2);
      expect(shown[0]).toContain(`src="${PHOTOS[0]}"`);
    }
    // An AUTO photo failing leaves the brand's choice alone.
    const pair = slide({
      photos: PHOTOS,
      own: { layout: "pair", photos: [LEFT, RIGHT] },
    });
    expect(withoutFailed(pair, new Set([PHOTOS[0]!])).own).not.toBeNull();
  });

  it("the CSS: WIDE edge to edge, centred, cover; no filter on the brand's photos", () => {
    const css = readFileSync(
      "src/features/catalog/BrandBannerSlide.module.css",
      "utf8",
    );
    expect(css).toMatch(/\.photoArea\[data-layout="wide"\]\s*\{\s*padding: 0;/);
    expect(css).toMatch(
      /\.widePhoto\s*\{[^}]*object-fit: cover;[^}]*object-position: center;/,
    );
    expect(css).toMatch(/\.photo\.photoTrue\s*\{\s*filter: none;/);
  });
});
