import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { BrandSummary, FeedCard } from "../../api/types";
import { feedQueryKey } from "../../shared/feedQuery";
import { BrandOnlyPlaque, brandFeedOf } from "../feed/FeedPage";
import { feedTexts } from "../../shared/messages";
import { brandsQueryKey } from "./BrandTiles";
import { HeroCarousel } from "./HeroCarousel";
import {
  HERO_AUTOPLAY_MS,
  heroBannerSlides,
  heroBrandSlides,
  nextSlide,
  previousSlide,
  scheduleAutoplay,
  settleTrack,
  slideAtTrack,
  slideForKey,
  slideForSwipe,
  trackPosition,
  trackSlides,
} from "./heroSlides";

function brand(name: string, productCount: number): BrandSummary {
  return {
    key: name.toLocaleLowerCase("uk"),
    name,
    logoUrl: null,
    productCount,
  };
}

let nextId = 0;
function cards(brandName: string, count: number, photo = true): FeedCard[] {
  return Array.from({ length: count }, () => {
    nextId += 1;
    return {
      id: `card-${nextId}`,
      name: `Річ ${nextId}`,
      brandName,
      priceUah: 1000,
      photoUrl: photo ? `https://cdn.example.com/${nextId}.jpg` : "",
      productUrl: `https://brand.example.com/${nextId}`,
      brandStoreCities: [],
    };
  });
}

// Eight brands: Bevza(demo) has the most photos but is never advertised; «Без фото» has none.
const brands: BrandSummary[] = [
  brand("Всі. Свої", 375),
  brand("Andre Tan", 300),
  brand("One By One", 300),
  brand("CHER'17", 209),
  brand("Gepur", 156),
  brand("Gunia Project", 85),
  brand("Bevza(demo)", 51),
  brand("Mamakazala", 13),
  brand("Без фото", 40),
];
const items: FeedCard[] = [
  ...cards("Bevza(demo)", 20),
  ...cards("Andre Tan", 9),
  ...cards("Всі. Свої", 8),
  ...cards("One By One", 7),
  ...cards("CHER'17", 6),
  ...cards("Gepur", 2),
  ...cards("Gepur", 4, false),
  ...cards("Gunia Project", 5),
  ...cards("Mamakazala", 3),
  ...cards("Без фото", 10, false),
];

describe("hero carousel: the six brands", () => {
  it("the brands with the most Published cards with a photo, no Bevza(demo)", () => {
    const slides = heroBrandSlides(brands, items);
    expect(slides.map((slide) => slide.name)).toEqual([
      "Andre Tan",
      "Всі. Свої",
      "One By One",
      "CHER'17",
      "Gunia Project",
      "Mamakazala",
    ]);
  });

  it("each brand is a slide with its colour (for a slide without a photo) and count from GET /api/brands", () => {
    const withLogos = brands.map((summary) =>
      summary.name === "Andre Tan"
        ? {
            ...summary,
            logoUrl: "/api/images/andre",
            logoBackground: "dark" as const,
          }
        : summary.name === "Mamakazala"
          ? {
              ...summary,
              logoUrl: "https://mamakazala.example/logo.png",
              logoBackground: "#020106" as const,
            }
          : summary,
    );
    const slides = heroBannerSlides(withLogos, items);
    expect(slides.map((slide) => slide.label)).toEqual(
      heroBrandSlides(brands, items).map((brand) => brand.name),
    );
    expect(slides[0]).toMatchObject({
      key: "andre tan",
      label: "Andre Tan",
      count: 300,
      background: "var(--brand-logo-dark-bg)",
      foreground: "var(--color-fixed-white)",
    });
    expect(slides.at(-1)).toMatchObject({
      background: "#020106",
      foreground: "var(--color-fixed-white)",
    });
    // No logo: the monogram colours, as on its tile.
    expect(slides[1]!.background).toMatch(/^var\(--monogram-/);
    // The logo itself is never on the slide.
    expect(JSON.stringify(slides)).not.toContain("/api/images/andre");
  });

  it("the photo: the brand's heroPhotoUrl, else its card photos; only the first brand slide loads at once", () => {
    const withHero = brands.map((summary) =>
      summary.name === "Всі. Свої"
        ? { ...summary, heroPhotoUrl: "https://vsisvoi.example/hero.jpg" }
        : summary.name === "Andre Tan"
          ? { ...summary, heroPhotoUrl: "javascript:alert(1)" }
          : summary,
    );
    const slides = heroBannerSlides(withHero, items);
    const photosOf = (name: string) =>
      heroBrandSlides(brands, items)
        .find((brand) => brand.name === name)!
        .photos.map((photo) => photo.photoUrl);
    // Andre Tan: an unsafe heroPhotoUrl is dropped, its 3 card photos stay in feed order.
    expect(slides[0]!.photos).toEqual(photosOf("Andre Tan"));
    expect(slides[0]!.photos).toHaveLength(3);
    // Всі. Свої: its banner photo first, then its card photos as stand-ins.
    expect(slides[1]!.photos).toEqual([
      "https://vsisvoi.example/hero.jpg",
      ...photosOf("Всі. Свої"),
    ]);
    expect(slides.map((slide) => slide.eagerPhoto)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it("the collection line comes from campaignCollection, else none", () => {
    const withCollection = brands.map((summary) =>
      summary.name === "Andre Tan"
        ? { ...summary, campaignCollection: "Осінь 2026" }
        : summary,
    );
    const slides = heroBannerSlides(withCollection, items);
    expect(slides[0]!.collection).toBe("Осінь 2026");
    expect(slides[1]!.collection).toBeNull();
  });
});

function renderCarousel(): string {
  const client = new QueryClient();
  client.setQueryData(feedQueryKey, {
    items,
    total: items.length,
    complete: true,
  });
  client.setQueryData(brandsQueryKey, brands);
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <HeroCarousel hedgehog={<a href="/feed">Свайпай і знаходь своє</a>} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("hero carousel: the slides", () => {
  it("7 slides: the hedgehog, then 6 brands; only the first is shown", () => {
    const html = renderCarousel();
    const slides = [...html.matchAll(/data-hero-slide="(\d+)"/g)].map((match) =>
      Number(match[1]),
    );
    expect(slides).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(html.match(/data-active="true"/g)?.length).toBe(2); // slide 1 + its dot
    expect(html).toContain("Свайпай і знаходь своє");
    // 7 dots (the hedgehog + 6 brands), «‹» (Попередній) at the left edge and «›» (Наступний)
    // at the right one, in that order in the DOM (and for Tab) too.
    expect(html.match(/Показати слайд \d/g)?.length).toBe(7);
    const arrows = html.slice(html.indexOf("_arrows_"), html.indexOf("_dots_"));
    const buttons = [
      ...arrows.matchAll(
        /<button[^>]*aria-label="([^"]*)"[^>]*>[\s\S]*?<\/button>/g,
      ),
    ];
    expect(buttons.map((match) => match[1])).toEqual([
      "Попередній слайд",
      "Наступний слайд",
    ]);
    // Each label on its own chevron and side: «‹» = M15 5l-7 7 7 7, «›» = M9 5l7 7-7 7.
    expect(buttons[0]![0]).toContain('d="M15 5l-7 7 7 7"');
    expect(buttons[0]![0]).toContain('data-side="left"');
    expect(buttons[1]![0]).toContain('d="M9 5l7 7-7 7"');
    expect(buttons[1]![0]).toContain('data-side="right"');
    // Never disabled, not on the first slide either.
    expect(arrows).not.toContain("disabled");
    expect(html).toContain('aria-label="Попередній слайд"');
    expect(html).toContain('aria-label="Наступний слайд"');
  });

  it("endless: a copy of the last brand before the hedgehog, copies of the hedgehog and the first brand after the last", () => {
    const html = renderCarousel();
    const track = html.slice(
      html.indexOf("_track_"),
      html.indexOf("_controls_"),
    );
    const places = [...track.matchAll(/data-hero-(slide|copy)="(\d+)"/g)].map(
      (match) => `${match[1]}${match[2]}`,
    );
    expect(places).toEqual([
      "copy7",
      "slide1",
      "slide2",
      "slide3",
      "slide4",
      "slide5",
      "slide6",
      "slide7",
      "copy1",
      "copy2",
    ]);
    // The copies are never read out or focused; the hedgehog's copy is the hedgehog.
    const copies = [...track.matchAll(/<div[^>]*data-hero-copy="\d+"[^>]*>/g)];
    for (const copy of copies) {
      expect(copy[0]).toContain('aria-hidden="true"');
      expect(copy[0]).toContain('inert=""');
      expect(copy[0]).not.toContain("role=");
    }
    expect(track.match(/Свайпай і знаходь своє/g)?.length).toBe(2);
    // The hedgehog is shown first: the track stands at place 1.
    expect(track).toMatch(/--index:1/);
  });

  it("a brand slide: one photo, the big name and «Переглянути» to its brand page /?brand=", () => {
    const html = renderCarousel();
    expect(html).toMatch(/<h2[^>]*_name_[^>]*>Andre Tan<\/h2>/);
    // The real slide 2 (the track begins with a copy of the last brand).
    const slide2 = html.slice(html.indexOf('data-hero-slide="2"'));
    const link = slide2.match(/<a[^>]*_cta_[^>]*>Переглянути<\/a>/)?.[0] ?? "";
    expect(link).toContain('href="/?brand=andre+tan"');
    expect(link).toContain(
      'aria-label="Переглянути бренд Andre Tan, 300 товарів"',
    );
    expect(html).toContain("--banner-bg:var(--monogram-");
    // One photo per brand slide, the first of its cards; only slide 2 loads it at once.
    const ownSlide = slide2.slice(0, slide2.indexOf('data-hero-slide="3"'));
    const photos = ownSlide.match(/<img[^>]*>/g) ?? [];
    expect(photos).toHaveLength(1);
    expect(photos[0]).toContain('alt="Andre Tan — фото колекції"');
    expect(photos[0]).not.toContain("loading=");
    const slide3 = html.slice(html.indexOf('data-hero-slide="3"'));
    expect(slide3.match(/<img[^>]*>/)?.[0]).toContain('loading="lazy"');
    // The old light slides and the gold «Свайпати …» are gone.
    expect(html).not.toContain("Свайпай колекцію бренду");
    expect(html).not.toContain('href="/feed?brand=');
    expect(html).not.toContain("Bevza");
  });

  it("the hedgehog stays slide 1, as it was", () => {
    const html = renderCarousel();
    expect(html).toMatch(
      /data-hero-slide="1"[^>]*>(<[^>]*>)*?<a href="\/feed">Свайпай і знаходь своє<\/a>/,
    );
  });

  it("the look: a row with a piece of the next slide, a 500ms slide, white square arrows at both edges", () => {
    const css = readFileSync(
      "src/features/catalog/HeroCarousel.module.css",
      "utf8",
    );
    expect(css).toMatch(
      /\.track \{[^}]*transform: translateX\(calc\(var\(--index, 0\) \* -1 \* \(100% - var\(--peek\)\)\)\);[^}]*transition: transform 500ms ease;/,
    );
    expect(css).toMatch(/--peek: 40px;/);
    expect(css).toMatch(
      /min-width: 1024px\) \{\s*\.carousel \{\s*--peek: 180px;/,
    );
    // The same square as before: white, no rounding, the shadow; in the middle of the height.
    expect(css).toMatch(
      /\.arrows \.arrow \{[^}]*position: absolute;[^}]*top: 50%;[^}]*width: var\(--arrow-size\);[^}]*height: var\(--arrow-size\);[^}]*border-radius: 0;[^}]*background: var\(--color-fixed-white\);[^}]*box-shadow: var\(--shadow-photo-button\);[^}]*transform: translateY\(-50%\);/,
    );
    // «‹» at the left edge, «›» at the right one, the same inset from each.
    expect(css).toMatch(
      /\.arrows \.arrow\[data-side="left"\] \{\s*left: var\(--arrow-inset\);/,
    );
    expect(css).toMatch(
      /\.arrows \.arrow\[data-side="right"\] \{\s*right: var\(--arrow-inset\);/,
    );
    expect(css).not.toMatch(/flex-direction: column/);
    // 44px 8px from the edges on a phone (never hidden there), 56px 16px from them from 768px.
    expect(css).toMatch(
      /\.carousel \{[^}]*--arrow-size: 44px;\s*--arrow-inset: var\(--space-1\);/,
    );
    expect(css).toMatch(
      /min-width: 768px\) \{\s*\.carousel \{[^}]*--arrow-size: 56px;\s*--arrow-inset: var\(--space-2\);/,
    );
    expect(css).not.toMatch(/\.arrows \{[^}]*display: none/);
    // The dots stay, white so they show on the photos: half see-through, the active one solid.
    expect(css).toMatch(
      /\.dot::before \{[^}]*border: 1px solid var\(--color-fixed-white\);[^}]*background: var\(--color-photo-veil-light\);/,
    );
    expect(css).toMatch(
      /\.dot\[data-active="true"\]::before \{\s*background: var\(--color-fixed-white\);\s*\}/,
    );
    expect(css).not.toContain("--color-gold");
  });

  it("«‹» never covers the slide's text: the slides start it right of the arrow", () => {
    const read = (name: string) =>
      readFileSync(`src/features/catalog/${name}`, "utf8");
    // With arrows the carousel says how much room «‹» takes: its inset + size + 8px.
    expect(renderCarousel()).toMatch(/<div[^>]*_carousel_[^>]*data-arrows=""/);
    expect(read("HeroCarousel.module.css")).toMatch(
      /\.carousel\[data-arrows\] \{\s*--hero-arrow-clearance: calc\(\s*var\(--arrow-inset\) \+ var\(--arrow-size\) \+ var\(--space-1\)\s*\);/,
    );
    // A brand slide: the name, the collection and the button start at least there (~8% of a
    // wide slide, 24px of a narrow one).
    const brand = read("BrandBannerSlide.module.css");
    expect(brand).toMatch(
      /--text-left: max\(var\(--space-3\), var\(--hero-arrow-clearance, 0px\)\);/,
    );
    expect(brand).toMatch(
      /--text-left: max\(8cqw, var\(--hero-arrow-clearance, 0px\)\);/,
    );
    expect(brand).toMatch(
      /padding: 0 var\(--space-3\) 56px var\(--text-left\);/,
    );
    expect(brand).toMatch(/padding: 0 0 0 var\(--text-left\);/);
    // The hedgehog banner on a phone (centred text): its left side clears «‹» too.
    expect(read("CatalogPage.module.css")).toMatch(
      /--banner-inset-left: max\(\s*var\(--banner-inset\),\s*var\(--hero-arrow-clearance, 0px\)\s*\);/,
    );
  });

  it("without brands yet: the hedgehog alone, no arrows or dots", () => {
    const client = new QueryClient();
    const html = renderToString(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <HeroCarousel hedgehog={<span>їжачок</span>} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(html.match(/data-hero-slide=/g)?.length).toBe(1);
    expect(html).not.toContain("Наступний слайд");
    // No arrow: the hedgehog's text keeps its own 16px.
    expect(html).not.toContain("data-arrows");
  });
});

describe("hero carousel: switching", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("switches by itself after 6 seconds", () => {
    vi.useFakeTimers();
    const advance = vi.fn();
    const stop = scheduleAutoplay(
      { paused: false, reducedMotion: false, count: 7 },
      advance,
    );
    vi.advanceTimersByTime(HERO_AUTOPLAY_MS - 1);
    expect(advance).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(advance).toHaveBeenCalledTimes(1);
    stop();
  });

  it("no auto-switching while paused, with prefers-reduced-motion or with one slide", () => {
    vi.useFakeTimers();
    const advance = vi.fn();
    scheduleAutoplay({ paused: true, reducedMotion: false, count: 7 }, advance);
    scheduleAutoplay({ paused: false, reducedMotion: true, count: 7 }, advance);
    scheduleAutoplay(
      { paused: false, reducedMotion: false, count: 1 },
      advance,
    );
    vi.advanceTimersByTime(10 * HERO_AUTOPLAY_MS);
    expect(advance).not.toHaveBeenCalled();
  });

  it("a manual switch starts the 6 seconds anew (the old timer is cleared)", () => {
    vi.useFakeTimers();
    const advance = vi.fn();
    const stop = scheduleAutoplay(
      { paused: false, reducedMotion: false, count: 7 },
      advance,
    );
    vi.advanceTimersByTime(4000);
    stop();
    scheduleAutoplay(
      { paused: false, reducedMotion: false, count: 7 },
      advance,
    );
    vi.advanceTimersByTime(4000);
    expect(advance).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2000);
    expect(advance).toHaveBeenCalledTimes(1);
  });

  it("the endless track: from the last slide on to the first, from the first back to the last", () => {
    const count = 7;
    expect(trackSlides(count)).toEqual([6, 0, 1, 2, 3, 4, 5, 6, 0, 1]);
    // The hedgehog (slide 0) at place 1, the last brand at place 7.
    expect(trackPosition(0, count)).toBe(1);
    expect(trackPosition(6, count)).toBe(7);
    // «›» on the last slide: place 8 = a copy of the hedgehog (the dots show slide 1), then a
    // jump to the real hedgehog at place 1 — on in the same direction, never back through all.
    expect(slideAtTrack(8, count)).toBe(0);
    expect(settleTrack(8, count)).toBe(1);
    // The piece of the next slide on the last one shows the hedgehog: the place after 7.
    expect(trackSlides(count)[trackPosition(6, count) + 1]).toBe(0);
    // «‹» on the hedgehog: place 0 = a copy of the last brand, then the jump to place 7.
    expect(slideAtTrack(0, count)).toBe(6);
    expect(settleTrack(0, count)).toBe(7);
    // One more step during the slide onto the copy: place 9 = the first brand, to place 2.
    expect(slideAtTrack(9, count)).toBe(1);
    expect(settleTrack(9, count)).toBe(2);
    // On a real slide: no jump.
    for (let place = 1; place <= count; place += 1) {
      expect(settleTrack(place, count)).toBeNull();
      expect(slideAtTrack(place, count)).toBe(place - 1);
    }
    // The hedgehog alone: no copies.
    expect(trackSlides(1)).toEqual([0]);
    expect(settleTrack(0, 1)).toBeNull();
  });

  it("the jump from a copy has no animation; prefers-reduced-motion: none at all", () => {
    const css = readFileSync(
      "src/features/catalog/HeroCarousel.module.css",
      "utf8",
    );
    expect(css).toMatch(
      /\.track\[data-animate="false"\] \{\s*transition: none;/,
    );
    expect(css).toMatch(
      /prefers-reduced-motion: reduce\) \{\s*\.track \{\s*transition: none;/,
    );
    // The scroll fade of the brand slides never reaches the hedgehog or its copy.
    expect(css).toMatch(/\.slide:not\(\[data-hedgehog\]\) \{/);
  });

  it("round and round; ← →; a finger swipe left = next", () => {
    expect(nextSlide(6, 7)).toBe(0);
    expect(previousSlide(0, 7)).toBe(6);
    expect(slideForKey("ArrowRight", 0, 7)).toBe(1);
    expect(slideForKey("ArrowLeft", 0, 7)).toBe(6);
    expect(slideForKey("Enter", 0, 7)).toBeNull();
    expect(slideForSwipe(-80, 5, 2, 7)).toBe(3);
    expect(slideForSwipe(80, 5, 2, 7)).toBe(1);
    expect(slideForSwipe(-10, 0, 2, 7)).toBeNull();
    expect(slideForSwipe(-60, 120, 2, 7)).toBeNull(); // a vertical scroll
  });
});

describe("/feed?brand=<key>", () => {
  it("the plaque «Бренд: ANDRE TAN ×» with a button that removes the filter", () => {
    const html = renderToString(
      <BrandOnlyPlaque name="ANDRE TAN" onRemove={() => {}} />,
    );
    expect(html).toContain("Бренд: ANDRE TAN");
    expect(html).toContain(
      'aria-label="Прибрати фільтр «ANDRE TAN» і свайпати все"',
    );
    expect(brandFeedOf(["andre tan"])).toBe("andre tan");
    expect(brandFeedOf([])).toBeNull();
    expect(brandFeedOf(["a", "b"])).toBeNull();
  });

  it("the end of a brand's cards", () => {
    expect(feedTexts.brandViewed("ANDRE TAN")).toBe(
      "Ви переглянули всі товари ANDRE TAN",
    );
    expect(feedTexts.swipeAll).toBe("Свайпати все");
    expect(feedTexts.toHome).toBe("На головну");
  });
});
