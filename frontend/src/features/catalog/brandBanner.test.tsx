import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { Link, MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { LogoBackground } from "../../api/types";
import {
  BrandBannerSlideView,
  longestWord,
  withoutFailed,
} from "./BrandBannerSlide";
import {
  brandBannerSlides,
  campaignsByKey,
  contrastRatio,
  slideColors,
  textOn,
  type BrandBannerSlide,
} from "./brandBanner";
import { brandOptions } from "./catalog";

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
  foreground: "var(--color-white)",
  logoUrl: null,
  photoUrl: null,
  collection: null,
  productPhotos: [],
  eagerPhotos: false,
  ...over,
});

const PHOTOS = [
  { id: "p1", name: "Сукня льняна", photoUrl: "https://cdn.example/1.jpg" },
  { id: "p2", name: "Жакет вовняний", photoUrl: "https://cdn.example/2.jpg" },
  { id: "p3", name: "Штани прямі", photoUrl: "https://cdn.example/3.jpg" },
];
const LOGO_URL = "https://brand.example/logo.png";

const imgs = (html: string) => html.match(/<img[^>]*>/g) ?? [];

const render = (node: ReactNode) =>
  renderToString(<MemoryRouter>{node}</MemoryRouter>);

describe("a brand's slide (BrandBannerSlide)", () => {
  it("the big name and «Переглянути бренд» → /?brand=<key>, scrolling up", () => {
    const scrollTo = vi.fn();
    vi.stubGlobal("window", { scrollTo });
    const tree = BrandBannerSlideView({ slide: slide() });
    const name = elements(tree).find((element) => element.type === "h2");
    expect(name?.props.children).toBe("Lucky Humanoid");
    const link = elements(tree).find((element) => element.type === Link);
    expect(link?.props.to).toBe("/?brand=lucky+humanoid");
    expect(link?.props.children).toBe("Переглянути бренд");
    expect(link?.props["aria-label"]).toBe(
      "Переглянути бренд Lucky Humanoid, 2 товари",
    );
    (link?.props.onClick as () => void)();
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
    vi.unstubAllGlobals();
  });

  it("in the brand's colours, the text and button by contrast", () => {
    expect(render(<BrandBannerSlideView slide={slide()} />)).toContain(
      'style="--banner-bg:#3f4234;--banner-fg:var(--color-white)"',
    );
  });

  it("the name is sized by its longest word, so a word is not split", () => {
    expect(longestWord("Mamakazala")).toBe(10);
    expect(longestWord("Gunia Project")).toBe(7);
    expect(render(<BrandBannerSlideView slide={slide()} />)).toMatch(
      /<h2[^>]*_name_[^>]*style="--name-longest:8">Lucky Humanoid<\/h2>/,
    );
  });

  it("«Колекція:» and its name only when the brand has a collection", () => {
    expect(render(<BrandBannerSlideView slide={slide()} />)).not.toContain(
      "Колекція:",
    );
    expect(
      render(<BrandBannerSlideView slide={slide({ collection: "SIL'" })} />),
    ).toMatch(
      /_collection_[^>]*><span>Колекція:<\/span><strong[^>]*>SIL&#x27;<\/strong>/,
    );
  });

  it("the campaign photo; without it the logo; without a logo the monogram", () => {
    const PHOTO = "https://brand.example/campaign.png";
    const LOGO = "https://brand.example/logo.png";
    const withPhoto = render(
      <BrandBannerSlideView
        slide={slide({ photoUrl: PHOTO, logoUrl: LOGO })}
      />,
    );
    expect(withPhoto).toMatch(
      /_mediaPhoto_[^>]*><img[^>]*_photo_[^>]*src="https:\/\/brand.example\/campaign.png"[^>]*alt="Кампанія Lucky Humanoid"/,
    );
    expect(withPhoto).not.toContain(LOGO);
    expect(
      render(<BrandBannerSlideView slide={slide({ logoUrl: LOGO })} />),
    ).toMatch(
      /_mediaLogo_[^>]*><img[^>]*src="https:\/\/brand.example\/logo.png"[^>]*alt="Логотип Lucky Humanoid"/,
    );
    const bare = render(<BrandBannerSlideView slide={slide()} />);
    expect(bare).not.toContain("<img");
    expect(bare).toMatch(/_monogram_[^>]*>LH<\/span>/);
  });

  it("a photo that fails reports its URL (the slide then falls back)", () => {
    const onImageError = vi.fn();
    const tree = BrandBannerSlideView({
      slide: slide({ photoUrl: "https://x.example/p.png" }),
      onImageError,
    });
    const img = elements(tree).find((element) => element.type === "img");
    (img?.props.onError as () => void)();
    expect(onImageError).toHaveBeenCalledWith("https://x.example/p.png");
  });
});

describe("the brand's product photos on the right", () => {
  it("2 photos side by side, the product name as alt; no logo beside them", () => {
    const html = render(
      <BrandBannerSlideView
        slide={slide({ productPhotos: PHOTOS, logoUrl: LOGO_URL })}
      />,
    );
    expect(html).toMatch(/_slide_[^"]*" data-photos="true"/);
    const shown = imgs(html);
    expect(shown).toHaveLength(2);
    expect(shown[0]).toMatch(
      /_productPhoto_[^>]*src="https:\/\/cdn.example\/1.jpg"[^>]*alt="Сукня льняна"/,
    );
    expect(shown[1]).toContain('alt="Жакет вовняний"');
    expect(html).not.toContain(LOGO_URL);
    expect(html).not.toContain("_monogram_");
  });

  it("lazy, except the photos of the first brand slide", () => {
    const lazy = render(
      <BrandBannerSlideView slide={slide({ productPhotos: PHOTOS })} />,
    );
    for (const img of imgs(lazy)) expect(img).toContain('loading="lazy"');
    const eager = render(
      <BrandBannerSlideView
        slide={slide({ productPhotos: PHOTOS, eagerPhotos: true })}
      />,
    );
    for (const img of imgs(eager)) expect(img).not.toContain("loading=");
  });

  it("no photos: the logo on the right", () => {
    const html = render(
      <BrandBannerSlideView slide={slide({ logoUrl: LOGO_URL })} />,
    );
    expect(html).not.toContain("data-photos");
    expect(html).not.toContain("_productPhoto");
    expect(html).toMatch(
      /_mediaLogo_[^>]*><img[^>]*src="https:\/\/brand.example\/logo.png"/,
    );
  });

  it("a photo that fails leaves and the next takes its place; all failed: the logo", () => {
    const onImageError = vi.fn();
    const tree = BrandBannerSlideView({
      slide: slide({ productPhotos: PHOTOS }),
      onImageError,
    });
    const first = elements(tree).find((element) => element.type === "img");
    (first?.props.onError as () => void)();
    expect(onImageError).toHaveBeenCalledWith("https://cdn.example/1.jpg");

    const full = slide({ productPhotos: PHOTOS, logoUrl: LOGO_URL });
    const afterOne = render(
      <BrandBannerSlideView
        slide={withoutFailed(full, new Set(["https://cdn.example/1.jpg"]))}
      />,
    );
    expect(imgs(afterOne).map((img) => /alt="([^"]*)"/.exec(img)?.[1])).toEqual(
      ["Жакет вовняний", "Штани прямі"],
    );
    const afterAll = render(
      <BrandBannerSlideView
        slide={withoutFailed(
          full,
          new Set(PHOTOS.map((photo) => photo.photoUrl)),
        )}
      />,
    );
    expect(afterAll).not.toContain("_productPhoto");
    expect(afterAll).toContain(`src="${LOGO_URL}"`);
  });

  it("the look: cover over the whole height, no frame or radius; 2 wide, 1 narrow", () => {
    const css = readFileSync(
      "src/features/catalog/BrandBannerSlide.module.css",
      "utf8",
    );
    const photo = /\.productPhoto \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(photo).toContain("object-fit: cover;");
    expect(photo).toContain("height: 100%;");
    expect(photo).not.toMatch(/border|radius/);
    expect(css).toMatch(
      /\.productPhotos \{[^}]*top: 0;[^}]*right: 0;[^}]*bottom: 0;/,
    );
    expect(css).toMatch(
      /\.productPhoto:nth-child\(n \+ 2\) \{\s*display: none;/,
    );
    expect(css).toMatch(
      /@container \(min-width: 560px\)[\s\S]*\.productPhoto:nth-child\(n \+ 2\) \{\s*display: block;/,
    );
    // The text column keeps its width beside the photos.
    expect(css).toMatch(/\.slide\[data-photos\] \.text \{\s*max-width: 58%;/);
  });
});

describe("the slide's colours (the same data as the brand's tile)", () => {
  it("logoBackground #rrggbb: that colour, the text by contrast", () => {
    expect(slideColors("gepur", "https://x/logo.png", "#ffcfd6")).toEqual({
      background: "#ffcfd6",
      foreground: "var(--color-black)",
    });
    expect(slideColors("mamakazala", "https://x/logo.png", "#020106")).toEqual({
      background: "#020106",
      foreground: "var(--color-white)",
    });
  });

  it("dark: the dark logo area colour with white text; light or none: white with black", () => {
    expect(slideColors("всі. свої", "https://x/l.svg", "dark")).toEqual({
      background: "var(--brand-logo-dark-bg)",
      foreground: "var(--color-white)",
    });
    for (const background of ["light", undefined] as const)
      expect(slideColors("gunia", "https://x/l.svg", background)).toEqual({
        background: "var(--color-white)",
        foreground: "var(--color-black)",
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
    expect(colors.background).toBe("var(--color-white)");
  });

  it("brandBannerSlides: one slide per brand, with its logo, colour and campaign", () => {
    const slides = brandBannerSlides(
      brandOptions([{ brandName: "Всі. Свої" }, { brandName: "Mint" }]),
      new Map([["всі. свої", "https://vsisvoi.ua/logo.svg"]]),
      new Map<string, LogoBackground>([["всі. свої", "dark"]]),
      new Map([
        [
          "всі. свої",
          { photoUrl: "https://vsisvoi.ua/c.png", collection: "SIL'" },
        ],
      ]),
    );
    const byLabel = (label: string) => slides.find((s) => s.label === label);
    expect(slides).toHaveLength(2);
    expect(byLabel("Всі. Свої")).toMatchObject({
      background: "var(--brand-logo-dark-bg)",
      logoUrl: "https://vsisvoi.ua/logo.svg",
      photoUrl: "https://vsisvoi.ua/c.png",
      collection: "SIL'",
    });
    expect(byLabel("Mint")).toMatchObject({ logoUrl: null, collection: null });
  });
});

describe("campaignsByKey (optional fields of GET /api/brands)", () => {
  it("only safe photo URLs and non-empty collections", () => {
    const campaigns = campaignsByKey([
      {
        key: "a",
        name: "A",
        logoUrl: null,
        productCount: 1,
        campaignPhotoUrl: "https://a.example/c.png",
        campaignCollection: "  Осінь  ",
      },
      {
        key: "b",
        name: "B",
        logoUrl: null,
        productCount: 1,
        campaignPhotoUrl: "javascript:alert(1)",
        campaignCollection: "Літо",
      },
      {
        key: "c",
        name: "C",
        logoUrl: null,
        productCount: 1,
        campaignPhotoUrl: null,
        campaignCollection: " ",
      },
      { key: "d", name: "D", logoUrl: null, productCount: 1 },
    ]);
    expect([...campaigns]).toEqual([
      ["a", { photoUrl: "https://a.example/c.png", collection: "Осінь" }],
      ["b", { photoUrl: null, collection: "Літо" }],
    ]);
  });
});
