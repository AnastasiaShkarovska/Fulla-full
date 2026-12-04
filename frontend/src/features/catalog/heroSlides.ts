import type { BrandSummary, FeedCard } from "../../api/types";
import { BRAND_PARAM } from "../../shared/filterLinks";
import { brandKey } from "./catalog";

/**
 * The hero carousel of the home page (HeroCarousel.tsx): slide 1 is the hedgehog banner, slides
 * 2–7 advertise the brands with the most Published cards with a photo. Pure helpers, tested in
 * heroCarousel.test.ts.
 */

/** How many brand slides follow the hedgehog. */
export const HERO_BRAND_SLIDES = 6;
/** Photos of a brand slide (one on a phone: CSS hides the others). */
export const HERO_BRAND_PHOTOS = 3;
/** Auto-advance: the next slide after this long, round and round. */
export const HERO_AUTOPLAY_MS = 6000;
/** A horizontal finger move longer than this switches the slide. */
export const HERO_SWIPE_PX = 40;

export interface HeroBrandSlide {
  /** brandKey(name): the ?brand= value of its swipe feed. */
  key: string;
  name: string;
  /** The first Published cards of the brand that have a photo, in the feed's order. */
  photos: readonly Pick<FeedCard, "id" | "name" | "photoUrl">[];
}

/** Demo brands («Bevza(demo)») are never advertised. */
function isDemoBrand(name: string): boolean {
  return /\(\s*demo\s*\)/iu.test(name);
}

function hasPhoto(card: { photoUrl: string | null | undefined }): boolean {
  return typeof card.photoUrl === "string" && card.photoUrl.trim() !== "";
}

/**
 * The brands of slides 2–7: those of GET /api/brands (no demo brands) with the most Published
 * cards with a photo in the feed; a tie goes to the bigger productCount, then the name. A brand
 * without a photo in the feed gets no slide.
 */
export function heroBrandSlides(
  brands: readonly BrandSummary[],
  items: readonly FeedCard[],
  limit: number = HERO_BRAND_SLIDES,
): HeroBrandSlide[] {
  const photos = new Map<string, FeedCard[]>();
  for (const card of items) {
    if (!hasPhoto(card)) continue;
    const key = brandKey(card.brandName);
    const list = photos.get(key);
    if (list === undefined) photos.set(key, [card]);
    else list.push(card);
  }
  return brands
    .filter((brand) => !isDemoBrand(brand.name))
    .map((brand) => ({ brand, cards: photos.get(brandKey(brand.key)) ?? [] }))
    .filter(({ cards }) => cards.length > 0)
    .sort(
      (a, b) =>
        b.cards.length - a.cards.length ||
        b.brand.productCount - a.brand.productCount ||
        a.brand.name.localeCompare(b.brand.name, "uk"),
    )
    .slice(0, limit)
    .map(({ brand, cards }) => ({
      key: brandKey(brand.key),
      name: brand.name,
      photos: cards
        .slice(0, HERO_BRAND_PHOTOS)
        .map(({ id, name, photoUrl }) => ({ id, name, photoUrl })),
    }));
}

/** «Свайпати <бренд>»: the swipe feed of this brand only, /feed?brand=<key>. */
export function brandFeedHref(key: string): string {
  return `/feed?${new URLSearchParams({ [BRAND_PARAM]: key }).toString()}`;
}

/** The slide after `index`, round and round. */
export function nextSlide(index: number, count: number): number {
  return count <= 0 ? 0 : (index + 1) % count;
}

/** The slide before `index`, round and round. */
export function previousSlide(index: number, count: number): number {
  return count <= 0 ? 0 : (index - 1 + count) % count;
}

/** ← / → while the carousel has the focus; anything else: null. */
export function slideForKey(
  key: string,
  index: number,
  count: number,
): number | null {
  if (key === "ArrowLeft") return previousSlide(index, count);
  if (key === "ArrowRight") return nextSlide(index, count);
  return null;
}

/** A finger move: left = the next slide, right = the previous one; short moves do nothing. */
export function slideForSwipe(
  deltaX: number,
  deltaY: number,
  index: number,
  count: number,
): number | null {
  if (Math.abs(deltaX) < HERO_SWIPE_PX || Math.abs(deltaX) <= Math.abs(deltaY))
    return null;
  return deltaX < 0 ? nextSlide(index, count) : previousSlide(index, count);
}

/**
 * Starts the timer of the next slide: `advance` once after HERO_AUTOPLAY_MS, unless the carousel
 * is paused (cursor over it, keyboard focus in it), the buyer asked for less motion, or there
 * is one slide only. Returns the cleanup; the carousel calls it again after every change of the
 * slide, so a manual switch starts the 6 seconds anew.
 */
export function scheduleAutoplay(
  {
    paused,
    reducedMotion,
    count,
  }: { paused: boolean; reducedMotion: boolean; count: number },
  advance: () => void,
): () => void {
  if (paused || reducedMotion || count < 2) return () => {};
  const timer = setTimeout(advance, HERO_AUTOPLAY_MS);
  return () => clearTimeout(timer);
}
