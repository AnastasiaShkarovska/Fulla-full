/* ---------- The brand slides of the hero carousel on the home page (heroSlides.ts) ----------
   One slide per brand: one photo over the whole slide (the brand's heroPhotoUrl, else its card
   photos), else the colour of its tile (logo background of GET /api/brands). */

import type { BrandSummary, LogoBackground } from "../../api/types";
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
   * The photo over the whole slide and its stand-ins, in order: the brand's `heroPhotoUrl`, then
   * the photos of its Published cards. One that fails to load gives way to the next; with none
   * left the slide shows `background`. Only safe URLs (isSafeImageUrl), no repeats.
   */
  photos: readonly string[];
  /** The line under the name; null → no line. */
  collection: string | null;
  /** Load the photo at once (the first brand slide); else lazily. */
  eagerPhoto: boolean;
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

/** The banner photo each brand chose in its cabinet (GET /api/brands heroPhotoUrl), by key. */
export function heroPhotosByKey(
  brands: readonly BrandSummary[] | undefined,
): ReadonlyMap<string, string> {
  const photos = new Map<string, string>();
  for (const brand of brands ?? []) {
    const url = brand.heroPhotoUrl?.trim() ?? "";
    if (url === "" || !isSafeImageUrl(url)) continue;
    const key = brandKey(brand.key || brand.name);
    if (!photos.has(key)) photos.set(key, url);
  }
  return photos;
}

/** The brand's banner photo first, then its card photos: safe URLs only, each once. */
export function photoCandidates(
  heroPhotoUrl: string | undefined,
  cardPhotos: readonly string[],
): string[] {
  const urls = [heroPhotoUrl ?? "", ...cardPhotos].map((url) => url.trim());
  return [...new Set(urls.filter((url) => url !== "" && isSafeImageUrl(url)))];
}

/** One slide per brand, in the given order. */
export function brandBannerSlides(
  options: readonly BrandBannerOption[],
  logos: ReadonlyMap<string, string>,
  logoBackgrounds: ReadonlyMap<string, LogoBackground>,
  collections: ReadonlyMap<string, string>,
  heroPhotos: ReadonlyMap<string, string>,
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
    photos: photoCandidates(heroPhotos.get(option.key), option.photos),
    collection: collections.get(option.key) ?? null,
    eagerPhoto: false,
  }));
}
