import type { BrandSummary, FeedCard } from "../../api/types";
import {
  brandBannerSlides,
  collectionsByKey,
  heroChoicesByKey,
  type BrandBannerSlide,
} from "./brandBanner";
import { logoBackgroundsByKey, logosByKey } from "./brandGrid";
import { brandKey } from "./catalog";
import { cardColorKeys, colorKeyOf, type ColorKey } from "../../shared/colors";

/**
 * The hero carousel of the home page (HeroCarousel.tsx): slide 1 is the hedgehog banner, slides
 * 2–7 advertise the brands with the most Published cards with a photo, each a BrandBannerSlide:
 * two photo cards beside a cherry panel, the big name, the collection and «Переглянути». Pure helpers,
 * tested in heroCarousel.test.tsx.
 */

/** How many brand slides follow the hedgehog. */
export const HERO_BRAND_SLIDES = 6;
/**
 * Card photos kept per brand slide (AUTO, and the fallback of WIDE / PAIR): the first two fill
 * its two photo cards; the others take a card's place, in turn, if its photo fails to load or is
 * too small.
 */
export const HERO_BRAND_PHOTOS = 4;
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
  /**
   * The Published cards of the brand that have a photo, best banner colour first (byHeroColor),
   * the feed's order within a colour; the next one takes over if a photo fails to load.
   */
  photos: readonly HeroBrandPhoto[];
}

export type HeroBrandPhoto = Pick<FeedCard, "id" | "name" | "photoUrl">;

/**
 * The photos of a brand slide are picked by their card's EXACT colour key (the colour of the
 * «Колір» filter, shared/colors.ts; GET /api/feed already sends it), never by its base group:
 * there burgundy is a shade of red, but on the banner red ≠ burgundy (a bright red item clashes
 * with the cherry panel). The harmonious palette, best first; change the tiers here.
 */
export const HERO_COLOR_PRIORITY: readonly (readonly ColorKey[])[] = [
  ["burgundy"],
  ["brown", "terracotta"],
  ["beige", "sand", "cream", "milky"],
  ["white"],
  ["olive", "khaki"],
  ["gray"],
  ["black"],
];

/**
 * Never on the banner: bright, cold or loud colours that fight the cherry panel and the warm
 * page. A card with any of them is left out, even if it has a harmonious colour as well (a red
 * and black longsleeve is still red).
 */
export const HERO_COLOR_EXCLUDED: readonly ColorKey[] = [
  "red",
  "pink",
  "powder",
  "orange",
  "yellow",
  "mustard",
  "blue",
  "light-blue",
  "navy",
  "green",
  "mint",
  "purple",
  "lavender",
  "multicolor",
  "metallic",
];

/** The rank of a card whose colour is not known at all: allowed, after every tier. */
export const HERO_RANK_UNKNOWN = HERO_COLOR_PRIORITY.length;
/** The rank of a card with an excluded colour: never picked while a harmonious one exists. */
export const HERO_RANK_EXCLUDED = HERO_RANK_UNKNOWN + 1;
/** The brand's first Published cards with a photo looked through for its slide. */
export const HERO_CARDS_LOOKED_AT = 40;

/**
 * The colours of a card for the banner: its colours (GET /api/feed), else the one its name says
 * («Бежева шовкова блуза» → beige; the same dictionary, colorKeyOf). Some brands' cards come
 * without colours at all (GEPUR: all of them), and their names still tell the colour.
 */
export function heroColorKeys(card: {
  name?: string;
  colors?: readonly { name: string }[];
}): ColorKey[] {
  const keys = cardColorKeys(card);
  if (keys.length > 0) return keys;
  const fromName = nameColorKey(card.name ?? "");
  return fromName === null ? [] : [fromName];
}

/**
 * The colour a product's name says: its first colour word («Бежева шовкова блуза з принтом» →
 * beige, the adjective leads), a print («з принтом» → multicolor) only when no colour word is
 * there; null when none.
 */
export function nameColorKey(name: string): ColorKey | null {
  const keys = name
    .split(/[\s,.;:()«»"]+/u)
    .map((word) => colorKeyOf(word))
    .filter((key): key is ColorKey => key !== null);
  return keys.find((key) => key !== "multicolor") ?? keys[0] ?? null;
}

/**
 * The rank of a card for the banner: the best tier among its colours (0 = burgundy); a card
 * with an excluded colour HERO_RANK_EXCLUDED, one whose colour is not known at all
 * HERO_RANK_UNKNOWN (after the tiers, before the excluded).
 */
export function heroColorRank(card: {
  name?: string;
  colors?: readonly { name: string }[];
}): number {
  const keys = heroColorKeys(card);
  if (keys.length === 0) return HERO_RANK_UNKNOWN;
  if (keys.some((key) => HERO_COLOR_EXCLUDED.includes(key))) {
    return HERO_RANK_EXCLUDED;
  }
  const tiers = keys
    .map((key) => HERO_COLOR_PRIORITY.findIndex((tier) => tier.includes(key)))
    .filter((tier) => tier >= 0);
  return tiers.length > 0 ? Math.min(...tiers) : HERO_RANK_EXCLUDED;
}

/** Is this card fit for the banner (a harmonious colour, or none known)? */
export function isHeroHarmonious(card: {
  name?: string;
  colors?: readonly { name: string }[];
}): boolean {
  return heroColorRank(card) < HERO_RANK_EXCLUDED;
}

/**
 * A brand's cards for the banner, best colour first; within a rank the feed's order stays
 * (a stable sort), so the slide shows the same photos on every visit.
 */
export function byHeroColor<
  Card extends { name?: string; colors?: readonly { name: string }[] },
>(cards: readonly Card[]): Card[] {
  return cards
    .map((card, index) => ({ card, index, rank: heroColorRank(card) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ card }) => card);
}

type HeroCard = {
  id: string;
  name?: string;
  photoUrl?: string | null;
  category?: string;
  colors?: readonly { name: string }[];
};

/**
 * The photos of a brand slide, in order: its first HERO_CARDS_LOOKED_AT cards, only the
 * harmonious ones (isHeroHarmonious), best colour first; the second is the best one of ANOTHER
 * category than the first (a T-shirt and trousers, not two T-shirts) when there is one, else the
 * next harmonious one. Each item and photo once; at most `limit` (the rest take a card's place if
 * a photo fails or is too small). One harmonious photo: one card. None at all: the brand's first
 * photos as they are — a slide without a photo would show the bare brand colour instead, and
 * those brands (all their cards bright) still deserve their slide.
 */
export function heroPhotoCards<Card extends HeroCard>(
  cards: readonly Card[],
  limit: number = HERO_BRAND_PHOTOS,
): Card[] {
  const seen = new Set<string>();
  const unique = cards.slice(0, HERO_CARDS_LOOKED_AT).filter((card) => {
    const key = card.photoUrl?.trim() ?? "";
    if (key === "" || seen.has(key) || seen.has(`id:${card.id}`)) return false;
    seen.add(key);
    seen.add(`id:${card.id}`);
    return true;
  });
  const harmonious = byHeroColor(unique).filter(isHeroHarmonious);
  if (harmonious.length === 0) return unique.slice(0, limit);
  const [first, ...rest] = harmonious;
  const otherCategory = rest.findIndex(
    (card) => (card.category ?? "other") !== (first!.category ?? "other"),
  );
  const second = otherCategory >= 0 ? rest.splice(otherCategory, 1) : [];
  return [first!, ...second, ...rest].slice(0, limit);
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
      photos: heroPhotoCards(cards).map(({ id, name, photoUrl }) => ({
        id,
        name,
        photoUrl,
      })),
    }));
}

/**
 * Slides 2–7 of the carousel: the brands of heroBrandSlides with the photos of their cards from
 * the feed (AUTO) and the brand's own choice (heroMode WIDE / PAIR, ADR-0032), collection and
 * colour from the same GET /api/brands (brandBanner.ts); no other request. Only the first brand slide loads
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
    heroChoicesByKey(brands),
  ).map((slide, index) => ({ ...slide, eagerPhoto: index === 0 }));
}

/**
 * ADR-0037: the slides with «Бренд тижня» first. `lead` is its slide (with the ribbon «Бренд
 * тижня», the brand's logo, «Дивитись бренд» as `cta`, loaded at once) when GET /api/rewards names a brand that has photos in the feed; it
 * goes before the hedgehog and is left out of the other brand slides. Without it (no winner, a
 * demo brand, no photo) the carousel is as before.
 */
export function heroSlidesWithLead(
  brands: readonly BrandSummary[],
  items: readonly FeedCard[],
  brandOfWeek: string | null,
  ribbon: string,
  cta?: string,
): { lead: BrandBannerSlide | null; brands: BrandBannerSlide[] } {
  const key = brandOfWeek === null ? null : brandKey(brandOfWeek);
  const winner =
    key === null ? [] : brands.filter((brand) => brandKey(brand.key) === key);
  const [lead] = heroBannerSlides(winner, items);
  if (lead === undefined) {
    return { lead: null, brands: heroBannerSlides(brands, items) };
  }
  const logo = logosByKey(winner).get(key ?? "");
  return {
    lead: {
      ...lead,
      ribbon,
      eagerPhoto: true,
      ...(logo === undefined ? {} : { logo }),
      ...(cta === undefined ? {} : { cta }),
    },
    brands: heroBannerSlides(
      brands.filter((brand) => brandKey(brand.key) !== key),
      items,
    ),
  };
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
