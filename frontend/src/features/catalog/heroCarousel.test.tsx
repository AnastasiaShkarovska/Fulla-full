import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { BrandSummary, FeedCard } from "../../api/types";
import { feedQueryKey } from "../../shared/feedQuery";
import { BrandOnlyPlaque, brandFeedOf } from "../feed/FeedPage";
import { feedTexts } from "../../shared/messages.uk";
import { brandsQueryKey } from "./BrandTiles";
import { HeroCarousel } from "./HeroCarousel";
import {
  HERO_AUTOPLAY_MS,
  brandFeedHref,
  heroBrandSlides,
  nextSlide,
  previousSlide,
  scheduleAutoplay,
  slideForKey,
  slideForSwipe,
} from "./heroCarousel";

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

  it("2–3 photos per brand: its first cards that have a photo", () => {
    const [andreTan] = heroBrandSlides(brands, items);
    const first = items.filter((card) => card.brandName === "Andre Tan");
    expect(andreTan!.photos.map((photo) => photo.id)).toEqual(
      first.slice(0, 3).map((card) => card.id),
    );
    for (const slide of heroBrandSlides(brands, items)) {
      expect(slide.photos.length).toBeGreaterThan(0);
      expect(slide.photos.length).toBeLessThanOrEqual(3);
      for (const photo of slide.photos) expect(photo.photoUrl).not.toBe("");
    }
  });

  it("the button of a brand opens the swipe feed of that brand only", () => {
    expect(brandFeedHref("andre tan")).toBe("/feed?brand=andre+tan");
    expect(new URLSearchParams("brand=andre+tan").get("brand")).toBe(
      "andre tan",
    );
    expect(brandFeedHref("cher'17")).toBe("/feed?brand=cher%2717");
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
    // 7 dots, arrows on the edges
    expect(html.match(/Показати слайд \d/g)?.length).toBe(7);
    expect(html).toContain('aria-label="Попередній слайд"');
    expect(html).toContain('aria-label="Наступний слайд"');
  });

  it("a brand slide: the name, «Свайпай колекцію бренду» and «СВАЙПАТИ <БРЕНД>» to /feed?brand=", () => {
    const html = renderCarousel();
    expect(html).toContain("ANDRE TAN");
    expect(html).toContain("Свайпай колекцію бренду");
    expect(html).toContain('href="/feed?brand=andre+tan"');
    expect(html).toContain("Свайпати ANDRE TAN");
    expect(html).not.toContain("BEVZA");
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
