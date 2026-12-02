/*
 * The hero banner sticks under the compact header while the content below slides over it
 * (HeroBanner.tsx). Its progress 0…1 is written to the CSS variable --hero-progress, and CSS
 * turns it into transform and opacity: 0 at the top of the page, 1 once the content covers the
 * banner completely.
 */

/**
 * Scroll distance until the content covers the banner: the content's top (in document
 * coordinates) has to come up to the line where the banner sticks. Never negative.
 */
export function heroCoverDistance(
  contentTopInDocument: number,
  stickyTop: number,
): number {
  const distance = contentTopInDocument - stickyTop;
  return Number.isFinite(distance) ? Math.max(distance, 0) : 0;
}

/** Share of the banner's height over which the photo fades out (--hero-photo-progress 0 → 1). */
export const HERO_PHOTO_FADE_SHARE = 0.4;

/**
 * Scroll distance over which the photo fades out: 0.4 of the banner's height, but never longer
 * than the scroll until the content starts to slide over the banner's bottom edge
 * (coverDistance − bannerHeight). So the photo is fully transparent before any part of it could
 * be seen cut off. If the content overlaps from the very start, the plain 0.4 share is used.
 */
export function heroPhotoFadeDistance(
  bannerHeight: number,
  coverDistance: number,
): number {
  const share = HERO_PHOTO_FADE_SHARE * bannerHeight;
  const untilOverlap = coverDistance - bannerHeight;
  if (!Number.isFinite(share) || share <= 0) return 0;
  return Number.isFinite(untilOverlap) && untilOverlap > 0
    ? Math.min(share, untilOverlap)
    : share;
}

/**
 * Progress for a scroll position: 0 at the top, 1 after `distance` px, clamped. Rubber-band
 * overscroll (negative scrollY) counts as 0; an unmeasured banner (distance ≤ 0) as 0.
 */
export function heroFoldProgress(scrollY: number, distance: number): number {
  if (!Number.isFinite(scrollY) || !(distance > 0)) return 0;
  return Math.min(Math.max(scrollY / distance, 0), 1);
}
