/* ---------- Slides of the «Бренди» carousel on the home page (BrandTiles.tsx) ----------
   One slide per brand, from the same data as the old tiles: the brand options of the catalogue,
   and the logo, its background and the optional campaign of GET /api/brands. */

import type { BrandSummary, LogoBackground } from "../../api/types";
import {
  brandColor,
  isLogoColor,
  isSafeImageUrl,
  type MonogramColor,
} from "./brandGrid";
import { brandKey, type BrandOption } from "./catalog";

export interface BrandBannerSlide {
  key: string;
  label: string;
  count: number;
  /** The slide's solid background: `#rrggbb` or a palette token `var(--…)`. */
  background: string;
  /** The text and the button: white on a dark background, black on a light one (≥ 4.5:1). */
  foreground: string;
  logoUrl: string | null;
  /** The campaign photo (a model on a transparent PNG); null → the logo. */
  photoUrl: string | null;
  /** «Колекція: …»; null → no block. */
  collection: string | null;
  /**
   * Product photos of the brand (its Published cards), shown on the right: 2 side by side, 1 on
   * a narrow slide. Empty → the campaign photo, else the logo.
   */
  productPhotos: readonly { id: string; name: string; photoUrl: string }[];
  /** Load the product photos at once (the first brand slide); else lazily. */
  eagerPhotos: boolean;
}

export interface BrandCampaign {
  photoUrl: string | null;
  collection: string | null;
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

const TEXT_TOKEN = {
  white: "var(--color-white)",
  black: "var(--color-black)",
} as const;

/** The palette token for white and the site's black; pure black as it is. */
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
  return { background: TEXT_TOKEN.white, foreground: TEXT_TOKEN.black };
}

/**
 * The optional campaign of each brand (GET /api/brands), by brand key: only safe photo URLs, only
 * non-empty collection names; brands with neither are left out.
 */
export function campaignsByKey(
  brands: readonly BrandSummary[] | undefined,
): ReadonlyMap<string, BrandCampaign> {
  const campaigns = new Map<string, BrandCampaign>();
  for (const brand of brands ?? []) {
    const photo = brand.campaignPhotoUrl?.trim() ?? "";
    const collection = brand.campaignCollection?.trim() ?? "";
    const photoUrl = photo !== "" && isSafeImageUrl(photo) ? photo : null;
    if (photoUrl === null && collection === "") continue;
    const key = brandKey(brand.key || brand.name);
    if (!campaigns.has(key))
      campaigns.set(key, {
        photoUrl,
        collection: collection === "" ? null : collection,
      });
  }
  return campaigns;
}

/** One slide per brand option, in the given order. */
export function brandBannerSlides(
  options: readonly BrandOption[],
  logos: ReadonlyMap<string, string>,
  logoBackgrounds: ReadonlyMap<string, LogoBackground>,
  campaigns: ReadonlyMap<string, BrandCampaign>,
): BrandBannerSlide[] {
  return options.map((option) => {
    const logoUrl = logos.get(option.key) ?? null;
    const campaign = campaigns.get(option.key);
    return {
      key: option.key,
      label: option.label,
      count: option.count,
      ...slideColors(option.key, logoUrl, logoBackgrounds.get(option.key)),
      logoUrl,
      photoUrl: campaign?.photoUrl ?? null,
      collection: campaign?.collection ?? null,
      productPhotos: [],
      eagerPhotos: false,
    };
  });
}
