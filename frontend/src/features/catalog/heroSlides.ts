import type { BrandSummary, FeedCard } from "../../api/types";
import {
  brandBannerSlides,
  collectionsByKey,
  heroPhotosByKey,
  type BrandBannerSlide,
} from "./brandBanner";
import { logoBackgroundsByKey, logosByKey } from "./brandGrid";
import { brandKey } from "./catalog";

/**
 * The hero carousel of the home page (HeroCarousel.tsx): slide 1 is the hedgehog banner, slides
 * 2–7 advertise the brands with the most Published cards with a photo, each a BrandBannerSlide:
 * one photo over the whole slide, the big name, the collection and «Переглянути». Pure helpers,
 * tested in heroCarousel.test.tsx.
 */

/** How many brand slides follow the hedgehog. */
export const HERO_BRAND_SLIDES = 6;
/**
 * Card photos kept per brand slide: the first one covers the slide (unless the brand chose a
 * heroPhotoUrl); the others take its place, in turn, if it fails to load.
 */
export const HERO_BRAND_PHOTOS = 3;
/** Auto-advance: the next slide after this long, round and round. */
export const HERO_AUTOPLAY_MS = 6000;
/** A horizontal finger move longer than this switches the slide. */
export const HERO_SWIPE_PX = 40;

export interface HeroBrand {
  /** brandKey(name): the ?brand= value of its brand page. */
  key: string;
  name: string;
  /** Its Published cards in the whole catalogue (GET /api/brands productCount). */
  count: number;
  /** The first Published cards of the brand that have a photo, in the feed's order. */
  photos: readonly HeroBrandPhoto[];
}

export type HeroBrandPhoto = Pick<FeedCard, "id" | "name" | "photoUrl">;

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
): HeroBrand[] {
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
      count: brand.productCount,
      photos: cards
        .slice(0, HERO_BRAND_PHOTOS)
        .map(({ id, name, photoUrl }) => ({ id, name, photoUrl })),
    }));
}

/**
 * Slides 2–7 of the carousel: the brands of heroBrandSlides with their photos (the brand's
 * heroPhotoUrl first, then the photos of its cards from the feed), collection and colour from
 * the same GET /api/brands (brandBanner.ts); no other request. Only the first brand slide loads
 * its photo at once.
 */
export function heroBannerSlides(
  brands: readonly BrandSummary[],
  items: readonly FeedCard[],
): BrandBannerSlide[] {
  return brandBannerSlides(
    heroBrandSlides(brands, items).map(({ key, name, count, photos }) => ({
      key,
      label: name,
      count,
      photos: photos.map((photo) => photo.photoUrl),
    })),
    logosByKey(brands),
    logoBackgroundsByKey(brands),
    collectionsByKey(brands),
    heroPhotosByKey(brands),
  ).map((slide, index) => ({ ...slide, eagerPhoto: index === 0 }));
}

/*
 * The endless row (HeroCarousel): with 2+ slides the track holds a copy of the last slide before
 * the first one and copies of the first two after the last one, so «вперед» from the last slide
 * slides on to the first (and the piece of the next slide on the right shows it), «назад» from
 * the first slides back to the last, both in their own direction. Once the slide is over, the
 * track jumps without animation from the copy to the real slide (settleTrack).
 * A track position counts the places in that row: 0 = the copy of the last slide, 1…count = the
 * real slides, count + 1 and count + 2 = the copies of the first two.
 */

/** The slide index (0…count − 1) shown at each place of the track, in order. */
export function trackSlides(count: number): number[] {
  if (count < 2) return count === 1 ? [0] : [];
  const real = Array.from({ length: count }, (_, index) => index);
  return [count - 1, ...real, 0, 1];
}

/** The track position of the real slide `index`. */
export function trackPosition(index: number, count: number): number {
  return count < 2 ? 0 : index + 1;
}

/** The slide shown at track position `position` (the copies count as their originals). */
export function slideAtTrack(position: number, count: number): number {
  if (count < 2) return 0;
  return (((position - 1) % count) + count) % count;
}

/** After sliding onto a copy: the position of its real slide; on a real slide: null. */
export function settleTrack(position: number, count: number): number | null {
  if (count < 2) return null;
  if (position < 1 || position > count) {
    return trackPosition(slideAtTrack(position, count), count);
  }
  return null;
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
