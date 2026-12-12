import type { FeedCard } from "../../api/types";
import { reviewTexts as t } from "../messages";
import { formatAverage } from "./reviewsApi";
import styles from "./Reviews.module.css";

/**
 * «★ 4.6 · 12» next to the name on the open card's front, from the feed's own numbers
 * (FeedCard.reviewsCount, ratingAverage); nothing without reviews.
 */
export function RatingBadge({
  card,
}: {
  card: Pick<FeedCard, "reviewsCount" | "ratingAverage">;
}) {
  const count = card.reviewsCount ?? 0;
  const average = card.ratingAverage;
  if (count <= 0 || average === undefined) return null;
  const shown = formatAverage(average);
  return (
    <p className={styles.badge} aria-label={t.badgeLabel(shown, count)}>
      <span className={styles.star} aria-hidden="true">
        ★
      </span>{" "}
      <span aria-hidden="true">{`${shown} · ${count}`}</span>
    </p>
  );
}
