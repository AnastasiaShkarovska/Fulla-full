import { useId, useState, type Ref, type SyntheticEvent } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import type { Review, ReviewSort } from "../../api/types";
import { CloseIcon } from "../icons";
import { reviewTexts as t } from "../messages";
import { handleCancelEvent, isBackdropClick } from "../modalControl";
import { ReviewEntry } from "./ReviewEntry";
import { getReviews, reviewsPageKey } from "./reviewsApi";
import { useModal } from "./useModal";
import styles from "./Reviews.module.css";

export const REVIEW_SORTS: readonly ReviewSort[] = ["new", "best", "worst"];

const stop = (event: Pick<SyntheticEvent, "stopPropagation">) =>
  event.stopPropagation();

export interface AllReviewsViewProps {
  titleId: string;
  brandName: string;
  sort: ReviewSort;
  reviews: readonly Review[];
  status: "loading" | "error" | "ready";
  hasMore: boolean;
  loadingMore: boolean;
  onSort: (sort: ReviewSort) => void;
  onMore: () => void;
  onRetry: () => void;
  onClose: () => void;
  dialogRef?: Ref<HTMLDialogElement>;
  closeRef?: Ref<HTMLButtonElement>;
}

/**
 * «Усі відгуки» in a native <dialog>, without hooks: «Нові», «Спершу кращі», «Спершу гірші»;
 * the reviews (long ones whole); «Показати ще» while the server has more.
 */
export function AllReviewsView({
  titleId,
  brandName,
  sort,
  reviews,
  status,
  hasMore,
  loadingMore,
  onSort,
  onMore,
  onRetry,
  onClose,
  dialogRef,
  closeRef,
}: AllReviewsViewProps) {
  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      data-no-flip=""
      data-no-swipe=""
      onCancel={(event) => handleCancelEvent(event, onClose)}
      onClick={(event) => {
        stop(event);
        if (isBackdropClick(event)) onClose();
      }}
      onPointerDown={stop}
      onKeyDown={stop}
    >
      <div className={styles.dialogContent}>
        <div className={styles.dialogHead}>
          <h2 id={titleId} className={styles.dialogTitle}>
            {t.allTitle}
          </h2>
          <button
            ref={closeRef}
            type="button"
            className={styles.close}
            aria-label={t.close}
            onClick={onClose}
          >
            <CloseIcon aria-hidden="true" />
          </button>
        </div>
        <div className={styles.sorts} role="group" aria-label={t.sortLabel}>
          {REVIEW_SORTS.map((value) => (
            <button
              key={value}
              type="button"
              className={styles.sortButton}
              aria-pressed={sort === value}
              onClick={() => onSort(value)}
            >
              {t.sorts[value]}
            </button>
          ))}
        </div>
        {status === "loading" && (
          <p className={styles.status} role="status">
            {t.loading}
          </p>
        )}
        {status === "error" && (
          <p className={styles.status} role="alert">
            {t.loadError}{" "}
            <button
              type="button"
              className={styles.linkButton}
              onClick={onRetry}
            >
              {t.retry}
            </button>
          </p>
        )}
        {status === "ready" && reviews.length === 0 && (
          <p className={styles.empty}>{t.empty}</p>
        )}
        {reviews.length > 0 && (
          <ul className={styles.list}>
            {reviews.map((review) => (
              <ReviewEntry
                key={review.id}
                review={review}
                brandName={brandName}
                foldLong={false}
              />
            ))}
          </ul>
        )}
        {hasMore && (
          <button
            type="button"
            className={styles.outlined}
            disabled={loadingMore}
            onClick={onMore}
          >
            {t.more}
          </button>
        )}
      </div>
    </dialog>
  );
}

/** «Усі відгуки» of a product: the pages of GET /api/products/{id}/reviews in the chosen order. */
export function AllReviewsDialog({
  productId,
  brandName,
  onClose,
}: {
  productId: string;
  brandName: string;
  onClose: () => void;
}) {
  const titleId = useId();
  const [sort, setSort] = useState<ReviewSort>("new");
  const { dialogRef, focusRef } = useModal<HTMLButtonElement>();
  const pages = useInfiniteQuery({
    queryKey: reviewsPageKey(productId, sort),
    queryFn: ({ pageParam }) => getReviews(productId, sort, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const reviews = pages.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <AllReviewsView
      titleId={titleId}
      brandName={brandName}
      sort={sort}
      reviews={reviews}
      status={pages.isPending ? "loading" : pages.isError ? "error" : "ready"}
      hasMore={pages.hasNextPage}
      loadingMore={pages.isFetchingNextPage}
      onSort={setSort}
      onMore={() => void pages.fetchNextPage()}
      onRetry={() => void pages.refetch()}
      onClose={onClose}
      dialogRef={dialogRef}
      closeRef={focusRef}
    />
  );
}
