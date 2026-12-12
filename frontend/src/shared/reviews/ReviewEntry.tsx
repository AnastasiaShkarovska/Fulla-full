import { useState } from "react";
import type { Review } from "../../api/types";
import { reviewTexts as t } from "../messages";
import {
  authorName,
  isLongReview,
  previewText,
  sizeFitLine,
} from "./reviewLogic";
import styles from "./Reviews.module.css";

/** «★★★★☆», read out as «4 з 5». */
export function StarsLine({ rating }: { rating: number }) {
  const full = Math.max(0, Math.min(5, Math.round(rating)));
  return (
    <span className={styles.stars} role="img" aria-label={t.starsLabel(full)}>
      {"★".repeat(full)}
      {"☆".repeat(5 - full)}
    </span>
  );
}

/**
 * One review, the same on the card's back and in «Усі відгуки»: the name, the stars, «Розмір S ·
 * В розмір», «✓ Купила на FULLA», the text (a long one folded, «Читати далі») and the brand's
 * reply in a grey block «<BRAND>: …».
 */
export function ReviewEntry({
  review,
  brandName,
  foldLong = true,
}: {
  review: Review;
  brandName: string;
  foldLong?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const long = foldLong && isLongReview(review.text);
  const sizeFit = sizeFitLine(review.sizeLabel, review.fit);
  return (
    <li className={styles.item} data-review-id={review.id}>
      <div className={styles.itemHead}>
        <span className={styles.author}>{authorName(review.author)}</span>
        <StarsLine rating={review.rating} />
      </div>
      {sizeFit !== null && <p className={styles.meta}>{sizeFit}</p>}
      {review.verifiedPurchase && (
        <p className={styles.verified}>{t.verified}</p>
      )}
      <p className={styles.text}>
        {long && !expanded ? previewText(review.text) : review.text}
      </p>
      {long && (
        <button
          type="button"
          className={styles.linkButton}
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? t.readLess : t.readMore}
        </button>
      )}
      {review.brandReply !== null && (
        <p className={styles.reply}>
          <span className={styles.replyBrand}>
            {t.brandReply(brandName || t.brandFallback)}
          </span>{" "}
          {review.brandReply}
        </p>
      )}
    </li>
  );
}
