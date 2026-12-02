/*
 * The hero banner "folds" while the page scrolls (HeroBanner.tsx): its progress 0…1 is written
 * to the CSS variable --hero-progress, and CSS turns it into clip-path, transform and opacity.
 */

/** Share of the banner's height over which it folds completely (0 → 1). */
export const HERO_FOLD_SHARE = 0.6;

/**
 * Fold progress for a scroll position: 0 at the top, 1 after `distance` px, clamped. Rubber-band
 * overscroll (negative scrollY) counts as 0; an unmeasured banner (distance ≤ 0) as unfolded.
 */
export function heroFoldProgress(scrollY: number, distance: number): number {
  if (!Number.isFinite(scrollY) || !(distance > 0)) return 0;
  return Math.min(Math.max(scrollY / distance, 0), 1);
}
