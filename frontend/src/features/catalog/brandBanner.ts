/* ---------- The brand slides of the hero carousel on the home page (heroSlides.ts) ----------
   One slide per brand, as the brand chose in its cabinet (ADR-0032, GET /api/brands heroMode):
   AUTO — two photos of its cards in calm colours (heroSlides.ts); WIDE — its one landscape photo
   over the whole right part; PAIR — its two portrait photos in the two cards. Without any photo:
   the colour of its tile (logo background of GET /api/brands). */

import type { BrandSummary, HeroMode, LogoBackground } from "../../api/types";
import {
  brandColor,
  isLogoColor,
  isSafeImageUrl,
  type MonogramColor,
} from "./brandGrid";
import { brandKey } from "./catalog";

export interface BrandBannerSlide {
  key: string;
  label: string;
  count: number;
  /**
   * The slide without a photo: its solid background, `#rrggbb` or a palette token `var(--…)`
   * (the colour of the brand's tile), with the name and the button in `foreground`.
   */
  background: string;
  /** The text and the button on `background`: white or black by contrast (≥ 4.5:1). */
  foreground: string;
  /**
   * AUTO's photos and their stand-ins, in order: the photos of its Published cards (heroSlides.ts
   * picks them). One that fails to load gives way to the next; with none left the slide shows
   * `background`. Only safe URLs (isSafeImageUrl), no repeats.
   */
  photos: readonly string[];
  /**
   * The brand's own choice (ADR-0032): WIDE with its photo, PAIR with its two, in its order;
   * null = AUTO. Shown in their true colours (no warm veil); if one fails to load, the slide
   * falls back to AUTO (`photos`).
   */
  own: OwnHero | null;
  /** The line under the name; null → no line. */
  collection: string | null;
  /** Load the photo at once (the first brand slide); else lazily. */
  eagerPhoto: boolean;
  /** ADR-0037: a ribbon over the name («Бренд тижня»); absent on the other slides. */
  ribbon?: string;
  /** ADR-0037: the brand's logo beside the name (only «Бренд тижня»; a safe URL). */
  logo?: string;
  /** ADR-0037: the button's own text («Дивитись бренд»); absent → «Переглянути». */
  cta?: string;
}

/** The brand's own hero photos (ADR-0032): «wide» = one, «pair» = two, in the brand's order. */
export interface OwnHero {
  layout: "wide" | "pair";
  photos: readonly string[];
}

/** A brand of the carousel with the photos of its cards (heroSlides.ts). */
export interface BrandBannerOption {
  key: string;
  label: string;
  count: number;
  photos: readonly string[];
}

const WHITE = "#ffffff";
/** --color-black of tokens.css: the site's black. */
const BLACK = "#0d0d0d";

/** WCAG 2 relative luminance of `#rrggbb`. */
export function luminance(hex: string): number {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** WCAG 2 contrast ratio of two `#rrggbb` colours (1…21). */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

/** Pure black: only where the site's black would stay under 4.5:1 (a mid grey). */
const PURE_BLACK = "#000000";

/** WCAG AA for the slide's text and button. */
export const MIN_CONTRAST = 4.5;

/**
 * The text colour on `background`: white or black, whichever contrasts more; the site's black
 * when it reaches 4.5:1, else pure black. One of white and pure black always reaches 4.5:1 (the
 * worst background, a mid grey, still gives ~4.6:1).
 */
export function textOn(background: `#${string}`): string {
  if (contrastRatio(background, WHITE) >= contrastRatio(background, PURE_BLACK))
    return WHITE;
  return contrastRatio(background, BLACK) >= MIN_CONTRAST ? BLACK : PURE_BLACK;
}

// The fixed tokens: the brand's colour stays the same in every «Тема сайту», so its text does.
const TEXT_TOKEN = {
  white: "var(--color-fixed-white)",
  black: "var(--color-fixed-black)",
} as const;

/** The fixed token for white and the site's black; pure black as it is. */
function textToken(color: string): string {
  if (color === WHITE) return TEXT_TOKEN.white;
  if (color === BLACK) return TEXT_TOKEN.black;
  return color;
}

/**
 * The colours of a brand's slide, the same as its tile had: the logo's own colour or the dark
 * area of a white logo (GET /api/brands logoBackground), white behind any other logo, and the
 * monogram colour of a brand without a logo (whose text colour tokens.css already pairs with it).
 */
export function slideColors(
  key: string,
  logoUrl: string | null,
  logoBackground: LogoBackground | undefined,
): { background: string; foreground: string } {
  if (logoUrl === null) {
    const color: MonogramColor = brandColor(key);
    return {
      background: `var(--monogram-${color}-bg)`,
      foreground: `var(--monogram-${color}-fg)`,
    };
  }
  if (logoBackground !== undefined && isLogoColor(logoBackground)) {
    return {
      background: logoBackground,
      foreground: textToken(textOn(logoBackground)),
    };
  }
  if (logoBackground === "dark") {
    // --color-olive-dark: 10:1 with white.
    return {
      background: "var(--brand-logo-dark-bg)",
      foreground: TEXT_TOKEN.white,
    };
  }
  // The logo's light plate (--color-logo-plate: white, a muted light one in the dark theme).
  return {
    background: "var(--color-logo-plate)",
    foreground: TEXT_TOKEN.black,
  };
}

/**
 * The collection of each brand (GET /api/brands campaignCollection), by brand key: only
 * non-empty names.
 */
export function collectionsByKey(
  brands: readonly BrandSummary[] | undefined,
): ReadonlyMap<string, string> {
  const collections = new Map<string, string>();
  for (const brand of brands ?? []) {
    const collection = brand.campaignCollection?.trim() ?? "";
    if (collection === "") continue;
    const key = brandKey(brand.key || brand.name);
    if (!collections.has(key)) collections.set(key, collection);
  }
  return collections;
}

/**
 * The brand's own choice for its slide (GET /api/brands heroMode + heroPhotoUrls, ADR-0032), by
 * key: WIDE with one safe photo, PAIR with two different safe photos; anything else (AUTO, a
 * missing or unsafe photo, an older backend without heroMode) is left out = AUTO.
 */
export function heroChoicesByKey(
  brands: readonly BrandSummary[] | undefined,
): ReadonlyMap<string, OwnHero> {
  const choices = new Map<string, OwnHero>();
  for (const brand of brands ?? []) {
    const own = ownHero(brand.heroMode, brand.heroPhotoUrls);
    if (own === null) continue;
    const key = brandKey(brand.key || brand.name);
    if (!choices.has(key)) choices.set(key, own);
  }
  return choices;
}

/** A mode with its photos → the slide's own photos; null = AUTO. */
export function ownHero(
  mode: HeroMode | undefined,
  urls: readonly (string | null)[] | null | undefined,
): OwnHero | null {
  const photos = (urls ?? [])
    .map((url) => url?.trim() ?? "")
    .filter((url) => url !== "" && isSafeImageUrl(url));
  if (mode === "WIDE" && photos.length >= 1) {
    return { layout: "wide", photos: photos.slice(0, 1) };
  }
  if (mode === "PAIR" && photos.length >= 2 && photos[0] !== photos[1]) {
    return { layout: "pair", photos: photos.slice(0, 2) };
  }
  return null;
}

/** An extra photo first (if any), then the card photos (the largest version of each, see
 *  largestPhotoUrl): safe URLs only, each once. Only the banner uses it, never the cards. */
export function photoCandidates(
  firstPhoto: string | undefined,
  cardPhotos: readonly string[],
): string[] {
  const urls = [firstPhoto ?? "", ...cardPhotos].map((url) => url.trim());
  return [
    ...new Set(
      urls
        .filter((url) => url !== "" && isSafeImageUrl(url))
        .map(largestPhotoUrl),
    ),
  ];
}

/** Shopify's size and crop parameters in the query (`?width=400&crop=center`). */
const SHOPIFY_QUERY_SIZE = new Set(["width", "height", "crop", "scale"]);

/**
 * The largest version of a photo, for the banner, where a card's photo is stretched over half
 * the screen. Rewrites only the address patterns whose full version is known to exist:
 * - Shopify (cdn.shopify.com, a shop's /cdn/shop/): `name_400x.jpg`, `name_400x600.jpg`,
 *   `name_x600@2x.jpg`, `name_400x_crop_center.jpg` and `?width=` / `&height=` / `&crop=` →
 *   the file without them (Shopify serves the original then);
 * - WordPress (/wp-content/uploads/): `name-300x400.jpg` → `name.jpg`, the uploaded file;
 *   `-scaled.jpg` is already WordPress's big version (2560px) and stays.
 * Any other address as it is: e.g. Gepur's `/simple/537/` and Andre Tan's `.1024x1150.jpg` have
 * no larger version on their servers (every other size is 404).
 */
export function largestPhotoUrl(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  const path = parsed.pathname;
  if (parsed.hostname === "cdn.shopify.com" || path.startsWith("/cdn/shop/")) {
    parsed.pathname = path.replace(
      /_(?:\d+x\d*|x\d+)(?:_crop_[a-z]+)?(?:@\dx)?(\.[a-z0-9]+)$/i,
      "$1",
    );
    for (const key of [...parsed.searchParams.keys()]) {
      if (SHOPIFY_QUERY_SIZE.has(key)) parsed.searchParams.delete(key);
    }
    return parsed.toString();
  }
  if (path.includes("/wp-content/uploads/")) {
    parsed.pathname = path.replace(/-\d+x\d+(\.[a-z0-9]+)$/i, "$1");
    return parsed.toString();
  }
  return url;
}

/** Enough pixels for the banner: the photo's area × the screen's density (at most 2) × 0.6. */
export function photoTooSmall(
  naturalWidth: number,
  areaWidth: number,
  devicePixelRatio: number,
): boolean {
  if (naturalWidth <= 0 || areaWidth <= 0) return false;
  return naturalWidth < areaWidth * Math.min(devicePixelRatio || 1, 2) * 0.6;
}

/**
 * The order to try a slide's photos in: the ones not yet found too small first (in their own
 * order), then the too small ones, the largest first. Once all are too small the largest stays
 * on screen: its own check finds nothing new, so the slide never goes round in a circle.
 */
export function photosBySize(
  photos: readonly string[],
  tooSmall: ReadonlyMap<string, number>,
): string[] {
  const fine = photos.filter((url) => !tooSmall.has(url));
  const small = photos
    .filter((url) => tooSmall.has(url))
    .sort((a, b) => (tooSmall.get(b) ?? 0) - (tooSmall.get(a) ?? 0));
  return [...fine, ...small];
}

/** One slide per brand, in the given order. */
export function brandBannerSlides(
  options: readonly BrandBannerOption[],
  logos: ReadonlyMap<string, string>,
  logoBackgrounds: ReadonlyMap<string, LogoBackground>,
  collections: ReadonlyMap<string, string>,
  heroChoices: ReadonlyMap<string, OwnHero>,
): BrandBannerSlide[] {
  return options.map((option) => ({
    key: option.key,
    label: option.label,
    count: option.count,
    // The logo only picks the colour of a slide without a photo; it is never shown.
    ...slideColors(
      option.key,
      logos.get(option.key) ?? null,
      logoBackgrounds.get(option.key),
    ),
    photos: photoCandidates(undefined, option.photos),
    own: heroChoices.get(option.key) ?? null,
    collection: collections.get(option.key) ?? null,
    eagerPhoto: false,
  }));
}
