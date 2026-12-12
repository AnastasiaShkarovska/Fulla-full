import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { Link, MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { BrandSummary, LogoBackground } from "../../api/types";
import {
  BrandBannerSlideView,
  longestWord,
  withoutFailed,
} from "./BrandBannerSlide";
import {
  brandBannerSlides,
  collectionsByKey,
  contrastRatio,
  heroPhotosByKey,
  photoCandidates,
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
  it("the big name and «ПЕРЕГЛЯНУТИ» → /?brand=<key>, scrolling up", () => {
    const scrollTo = vi.fn();
    vi.stubGlobal("window", { scrollTo });
    const tree = BrandBannerSlideView({ slide: slide() });
    const name = elements(tree).find((element) => element.type === "h2");
    expect(name?.props.children).toBe("Lucky Humanoid");
    const link = elements(tree).find((element) => element.type === Link);
    expect(link?.props.to).toBe("/?brand=lucky+humanoid");
    expect(link?.props.children).toBe("Переглянути");
    expect(link?.props["aria-label"]).toBe(
      "Переглянути бренд Lucky Humanoid, 2 товари",
    );
    (link?.props.onClick as () => void)();
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
    vi.unstubAllGlobals();
  });

  it("one photo over the whole slide, «{Бренд} — фото колекції» as alt; no logo, no second photo", () => {
    const html = render(
      <BrandBannerSlideView slide={slide({ photos: PHOTOS })} />,
    );
    expect(html).toMatch(/_slide_[^"]*" data-photo=""/);
    const shown = imgs(html);
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatch(
      /_photo_[^>]*src="https:\/\/cdn.example\/hero.jpg"[^>]*alt="Lucky Humanoid — фото колекції"/,
    );
    expect(html).toMatch(/_shade_[^>]*aria-hidden="true"/);
    for (const gone of ["_logo_", "_monogram_", "_productPhoto", "_media"])
      expect(html).not.toContain(gone);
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
    const img = elements(tree).find((element) => element.type === "img");
    (img?.props.onError as () => void)();
    expect(onImageError).toHaveBeenCalledWith("https://cdn.example/hero.jpg");

    const full = slide({ photos: PHOTOS });
    const afterOne = render(
      <BrandBannerSlideView
        slide={withoutFailed(full, new Set(["https://cdn.example/hero.jpg"]))}
      />,
    );
    expect(imgs(afterOne)).toHaveLength(1);
    expect(imgs(afterOne)[0]).toContain('src="https://cdn.example/1.jpg"');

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
    const name = /\.name \{([^}]*)\}/.exec(css())?.[1] ?? "";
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

  it("the look: the photo covers it at 70%, the shade from the left (from the bottom on a phone)", () => {
    expect(css()).toMatch(
      /\.photo \{[^}]*inset: 0;[^}]*object-fit: cover;\s*object-position: 70% center;/,
    );
    const gradient = (angle: string) =>
      new RegExp(
        `\\.shade \\{[^}]*background: linear-gradient\\(\\s*${angle},\\s*var\\(--color-photo-shade-strong\\) 0%,\\s*var\\(--color-photo-shade\\) 45%,\\s*transparent 70%\\s*\\);`,
      );
    expect(css()).toMatch(gradient("0deg"));
    expect(wideCss()).toMatch(gradient("90deg"));
    // Wide: the text vertically centred, ~8% from the left (right of «‹»); narrow: at the bottom.
    expect(css()).toMatch(/\.inner \{[^}]*align-items: flex-end;/);
    expect(wideCss()).toMatch(
      /\.inner \{\s*--text-left: max\(8cqw, var\(--hero-arrow-clearance, 0px\)\);[^}]*align-items: center;/,
    );
  });

  it("«ПЕРЕГЛЯНУТИ»: a white frame on a transparent ground; white with black text on hover", () => {
    const cta = /\.cta,\s*\.cta:visited \{([^}]*)\}/.exec(css())?.[1] ?? "";
    expect(cta).toContain("border: 2px solid var(--slide-fg);");
    expect(cta).toContain("background-color: transparent;");
    expect(cta).toContain("color: var(--slide-fg);");
    expect(cta).toContain("text-transform: uppercase;");
    expect(css()).toMatch(
      /\.cta:hover \{\s*background-color: var\(--slide-fg\);\s*color: var\(--slide-fg-inverse\);/,
    );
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
      new Map([["всі. свої", "https://vsisvoi.ua/hero.jpg"]]),
    );
    expect(slides).toHaveLength(2);
    expect(slides[0]).toEqual({
      key: "всі. свої",
      label: "Всі. Свої",
      count: 3,
      background: "var(--brand-logo-dark-bg)",
      foreground: "var(--color-fixed-white)",
      photos: [
        "https://vsisvoi.ua/hero.jpg",
        "https://vsisvoi.ua/1.jpg",
        "https://vsisvoi.ua/2.jpg",
      ],
      collection: "SIL'",
      eagerPhoto: false,
    });
    expect(slides[1]).toMatchObject({ photos: [], collection: null });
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

  it("heroPhotosByKey: only safe photo URLs", () => {
    expect([
      ...heroPhotosByKey([
        summary("a", { heroPhotoUrl: "https://a.example/hero.jpg" }),
        summary("b", { heroPhotoUrl: "javascript:alert(1)" }),
        summary("c", { heroPhotoUrl: "http://c.example/hero.jpg" }),
        summary("d", { heroPhotoUrl: null }),
        summary("e", {}),
      ]),
    ]).toEqual([["a", "https://a.example/hero.jpg"]]);
  });
});
