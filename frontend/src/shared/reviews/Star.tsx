import { useId } from "react";
import { reviewTexts as t } from "../messages";
import styles from "./Reviews.module.css";

/** The one soft star of the reviews (rounded points), viewBox 0 0 24 24. */
export const STAR_PATH =
  "M10.79 3.21c.45-1.08 1.98-1.08 2.42 0l2.08 5.01 5.4.43c1.17.09 1.64 1.55.75 2.31l-4.12 3.52 1.26 5.28c.27 1.13-.96 2.03-1.96 1.42L12 18.35l-4.63 2.83c-1 .61-2.23-.29-1.96-1.42l1.26-5.28-4.12-3.52c-.89-.76-.42-2.22.75-2.31l5.4-.43 2.08-5.01z";

/**
 * One star, everywhere the reviews show stars (the form, the list, the averages). `fill`: how
 * much of it is gold, 0–1 (a part of an average: 0.3 of the fifth star of 4.3); the rest is
 * the empty beige (--star-empty). Without `fill` it takes its colour from the parent
 * (currentColor): the form's states and the single ★ before a number. Decorative: the parent
 * names the rating.
 */
export function Star({
  fill,
  className,
}: {
  fill?: number;
  className?: string;
}) {
  const clipId = useId();
  const part = fill === undefined ? null : Math.max(0, Math.min(1, fill));
  return (
    <svg
      className={`${styles.starIcon} ${className ?? ""}`}
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      aria-hidden="true"
      focusable="false"
      data-fill={part === null ? undefined : part}
    >
      {part === null ? (
        <path d={STAR_PATH} fill="currentColor" />
      ) : (
        <>
          <path d={STAR_PATH} fill="var(--star-empty)" />
          {part > 0 && (
            <>
              <clipPath id={clipId}>
                <rect
                  x="0"
                  y="0"
                  width={Math.round(24 * part * 100) / 100}
                  height="24"
                />
              </clipPath>
              <path
                d={STAR_PATH}
                fill="var(--star-filled)"
                clipPath={`url(#${clipId})`}
              />
            </>
          )}
        </>
      )}
    </svg>
  );
}

/** How much of each of the 5 stars is gold for a rating: 4.3 → [1, 1, 1, 1, 0.3]. */
export function starFills(rating: number): number[] {
  const value = Math.max(0, Math.min(5, rating));
  return [0, 1, 2, 3, 4].map(
    (index) => Math.round(Math.max(0, Math.min(1, value - index)) * 100) / 100,
  );
}

/**
 * Five stars of a rating, not interactive: gold full ones, beige empty ones; an average's
 * fraction as a partly filled star. Read out as one image: «4 з 5» for a review's own rating,
 * «Оцінка 4,3 з 5» for an average.
 */
export function StarRating({
  rating,
  average = false,
  className,
}: {
  rating: number;
  /** An average (4.3): read out as «Оцінка 4,3 з 5»; else a whole review rating. */
  average?: boolean;
  className?: string;
}) {
  const shown = average ? rating : Math.round(rating);
  return (
    <span
      className={`${styles.starRating} ${className ?? ""}`}
      role="img"
      aria-label={
        average
          ? t.averageStarsLabel(shown)
          : t.starsLabel(Math.max(0, Math.min(5, shown)))
      }
    >
      {starFills(shown).map((fill, index) => (
        <Star key={index} fill={fill} />
      ))}
    </span>
  );
}
