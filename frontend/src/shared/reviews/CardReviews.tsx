import { useContext, useState, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { QueryClientContext, useQuery } from "@tanstack/react-query";
import { useInRouterContext } from "react-router";
import type { FeedCard, Review, ReviewPage } from "../../api/types";
import { useBuyerSession } from "../buyerSession";
import { reviewTexts as t } from "../messages";
import { AllReviewsDialog } from "./AllReviewsDialog";
import { ReviewEntry } from "./ReviewEntry";
import { ReviewFormDialog } from "./ReviewFormDialog";
import { CARD_REVIEWS_SHOWN, cardReviewAction, fitChips } from "./reviewLogic";
import {
  formatAverage,
  getMyReview,
  getReviewable,
  getReviews,
  myReviewKey,
  reviewableKey,
  reviewsKey,
} from "./reviewsApi";
import { StarRating } from "./Star";
import styles from "./Reviews.module.css";

const stop = (event: Pick<SyntheticEvent, "stopPropagation">) =>
  event.stopPropagation();

/** The card's first page of reviews (the newest): its own key, apart from «Усі відгуки». */
export const cardReviewsKey = (productId: string) =>
  [...reviewsKey(productId), "card"] as const;

export interface CardReviewsViewProps {
  page: ReviewPage | null;
  brandName: string;
  /**
   * «Залишити відгук» (a buyer who received it, no review yet), «Редагувати мій відгук» (its
   * author) or no button (everybody else).
   */
  action: "write" | "edit" | null;
  onAll: () => void;
  onWrite: () => void;
}

/**
 * «Відгуки · N» on the back of the open card, without hooks: «★ 4.6» on the right, the fit
 * chips that somebody said, the 2 newest reviews, «Усі відгуки →» and the outlined «Залишити
 * відгук» (only for a buyer who received the product) or «Редагувати мій відгук». Clicks, taps and keys inside never flip or swipe the card
 * (data-no-flip, data-no-swipe, like the sizes).
 */
export function CardReviewsView({
  page,
  brandName,
  action,
  onAll,
  onWrite,
}: CardReviewsViewProps) {
  const count = page?.summary.count ?? 0;
  const average = page?.summary.average ?? null;
  const shown = (page?.items ?? []).slice(0, CARD_REVIEWS_SHOWN);
  const chips = page === null ? [] : fitChips(page.summary);
  return (
    <section
      className={styles.section}
      aria-label={t.sectionTitle(count)}
      data-no-flip=""
      data-no-swipe=""
      onClick={stop}
      onPointerDown={stop}
      onKeyDown={stop}
    >
      <div className={styles.head}>
        <h3 className={styles.title}>{t.sectionTitle(count)}</h3>
        {average !== null && count > 0 && (
          <span className={styles.average}>
            {/* 5 stars, the last partly filled (4.3), read out «Оцінка 4,3 з 5». */}
            <StarRating rating={average} average />{" "}
            <span aria-hidden="true">{formatAverage(average)}</span>
          </span>
        )}
        {/* In the same row as «Відгуки · N»: always seen, even at the very bottom of the back. */}
        {action !== null && (
          <button
            type="button"
            className={styles.outlined}
            data-review-action=""
            onClick={onWrite}
          >
            {action === "edit" ? t.editMine : t.write}
          </button>
        )}
      </div>
      {chips.length > 0 && (
        <ul className={styles.chips} aria-label={t.fitSummaryLabel}>
          {chips.map((chip) => (
            <li key={chip.fit} className={styles.chip}>
              {chip.label}
            </li>
          ))}
        </ul>
      )}
      {page !== null && count === 0 && (
        <p className={styles.empty}>{t.empty}</p>
      )}
      {shown.length > 0 && (
        <ul className={styles.list}>
          {shown.map((review) => (
            <ReviewEntry
              key={review.id}
              review={review}
              brandName={brandName}
            />
          ))}
        </ul>
      )}
      {/* Always, even with no reviews: the window then says there are none yet. */}
      {page !== null && (
        <button type="button" className={styles.linkButton} onClick={onAll}>
          {t.all}
        </button>
      )}
    </section>
  );
}

/**
 * The reviews of the open card's back. Needs TanStack Query and the router (the card is also
 * drawn in tests without them: then nothing).
 */
export function CardReviews({ card }: { card: FeedCard }) {
  const hasQueries = useContext(QueryClientContext) !== undefined;
  const inRouter = useInRouterContext();
  if (!hasQueries || !inRouter) return null;
  return <CardReviewsInner card={card} />;
}

function CardReviewsInner({ card }: { card: FeedCard }) {
  const session = useBuyerSession();
  const [dialog, setDialog] = useState<"all" | "form" | null>(null);
  const page = useQuery({
    queryKey: cardReviewsKey(card.id),
    queryFn: () => getReviews(card.id),
  });
  const mine = useQuery<Review | null>({
    queryKey: myReviewKey(card.id),
    queryFn: () => getMyReview(card.id),
    enabled: session.isLoggedIn,
  });
  // «Що я можу оцінити»: the button only for a buyer who received this product.
  const reviewable = useQuery({
    queryKey: reviewableKey,
    queryFn: getReviewable,
    enabled: session.isLoggedIn,
  });
  const ownReview = session.isLoggedIn ? (mine.data ?? null) : null;
  const purchase =
    reviewable.data?.toReview.find((item) => item.productId === card.id) ??
    null;
  const action = session.isLoggedIn
    ? cardReviewAction(
        card.id,
        ownReview !== null,
        reviewable.data?.toReview ?? null,
      )
    : null;

  return (
    <>
      <CardReviewsView
        page={page.data ?? null}
        brandName={card.brandName}
        action={action}
        onAll={() => setDialog("all")}
        onWrite={() => setDialog("form")}
      />
      {dialog === "all" &&
        createPortal(
          <AllReviewsDialog
            productId={card.id}
            brandName={card.brandName}
            onClose={() => setDialog(null)}
          />,
          document.body,
        )}
      {dialog === "form" &&
        createPortal(
          <ReviewFormDialog
            productId={card.id}
            purchasedSize={purchase?.sizeLabel ?? null}
            mine={ownReview}
            onClose={() => setDialog(null)}
          />,
          document.body,
        )}
    </>
  );
}
