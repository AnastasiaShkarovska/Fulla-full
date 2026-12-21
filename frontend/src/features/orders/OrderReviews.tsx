import { useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import type { PurchasedItem, Review } from "../../api/types";
import { reviewTexts as t } from "../../shared/messages";
import { ReviewFormDialog } from "../../shared/reviews/ReviewFormDialog";
import { getMyReview, myReviewKey } from "../../shared/reviews/reviewsApi";
import { StarRating } from "../../shared/reviews/Star";
import styles from "./OrderReviews.module.css";

/** The row of a received line in «Мої замовлення»: its id, the prompt's link goes there. */
export const purchaseAnchor = (orderItemId: string) => `review-${orderItemId}`;

/**
 * Above «Мої замовлення» while something waits for a rating: «Оціни нещодавні покупки — це
 * допоможе іншим з розміром», how many, and a link to the first line. Nothing otherwise.
 */
export function ReviewPromptView({
  toReview,
}: {
  toReview: readonly PurchasedItem[];
}) {
  const first = toReview[0];
  if (first === undefined) return null;
  return (
    <aside className={styles.prompt} aria-label={t.promptText}>
      <p className={styles.promptText}>
        {t.promptText}
        <span className={styles.promptCount}>
          {t.promptCount(toReview.length)}
        </span>
      </p>
      <a
        className={styles.promptLink}
        href={`#${purchaseAnchor(first.orderItemId)}`}
      >
        {t.promptLink} →
      </a>
    </aside>
  );
}

/**
 * The received lines of one order: the photo, the name, the size and «Залишити відгук», or «Ваш
 * відгук ★★★★☆» with «Змінити» once reviewed. Nothing for an order not received yet.
 */
export function PurchaseReviewsView({
  items,
  onOpen,
}: {
  items: readonly PurchasedItem[];
  onOpen: (item: PurchasedItem) => void;
}) {
  if (items.length === 0) return null;
  return (
    <ul className={styles.list} aria-label={t.orderReviewsLabel}>
      {items.map((item) => (
        <li
          key={item.orderItemId}
          id={purchaseAnchor(item.orderItemId)}
          className={styles.row}
        >
          {item.photoUrl ? (
            <img
              className={styles.photo}
              src={item.photoUrl}
              alt=""
              loading="lazy"
            />
          ) : (
            <span className={styles.photo} aria-hidden="true" />
          )}
          <span className={styles.body}>
            <span className={styles.name}>{item.productName}</span>
            {item.sizeLabel !== "" && (
              <span className={styles.meta}>{t.size(item.sizeLabel)}</span>
            )}
          </span>
          {item.rating === null ? (
            <button
              type="button"
              className={styles.leave}
              aria-label={t.leaveFor(item.productName)}
              onClick={() => onOpen(item)}
            >
              {t.leave}
            </button>
          ) : (
            <span className={styles.yours}>
              <span>{t.yours}</span>
              <StarRating rating={item.rating} className={styles.stars} />
              <button
                type="button"
                className={styles.change}
                aria-label={t.changeOf(item.productName)}
                onClick={() => onOpen(item)}
              >
                {t.change}
              </button>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * The review form of a received line: an empty one, or the buyer's review to change (read first).
 * Mounted only while open.
 */
export function PurchaseReviewDialog({
  item,
  onClose,
}: {
  item: PurchasedItem;
  onClose: () => void;
}) {
  const editing = item.rating !== null;
  const mine = useQuery<Review | null>({
    queryKey: myReviewKey(item.productId),
    queryFn: () => getMyReview(item.productId),
    enabled: editing,
  });
  if (editing && mine.data === undefined) return null;
  return createPortal(
    <ReviewFormDialog
      productId={item.productId}
      purchasedSize={item.sizeLabel}
      mine={editing ? (mine.data ?? null) : null}
      onClose={onClose}
    />,
    document.body,
  );
}

/** The open line of «Мої замовлення»: one dialog at a time. */
export function usePurchaseReview() {
  const [open, setOpen] = useState<PurchasedItem | null>(null);
  const dialog =
    open === null ? null : (
      <PurchaseReviewDialog item={open} onClose={() => setOpen(null)} />
    );
  return { open: setOpen, dialog };
}
