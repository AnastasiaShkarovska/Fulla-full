import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
  type SyntheticEvent,
} from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import type { Review, ReviewFit } from "../../api/types";
import { errorCodeOf, errorMessage } from "../errors";
import { CloseIcon } from "../icons";
import { messages, reviewTexts as t } from "../messages";
import { handleCancelEvent, isBackdropClick } from "../modalControl";
import {
  EMPTY_REVIEW_FORM,
  FIT_ANSWERS,
  ratingForKey,
  reviewRequest,
  validateReview,
  type ReviewFormErrors,
  type ReviewFormValues,
} from "./reviewLogic";
import {
  REVIEW_TEXT_MAX,
  deleteMyReview,
  myReviewKey,
  putMyReview,
  reviewableKey,
  reviewsKey,
} from "./reviewsApi";
import { Star } from "./Star";
import { useModal } from "./useModal";
import styles from "./Reviews.module.css";

type Stoppable = Pick<SyntheticEvent, "stopPropagation">;
/** Nothing inside a dialog opened from a card may flip, swipe or open the card. */
const stop = (event: Stoppable) => event.stopPropagation();

/** The form's values for an existing review (edit) or an empty form. */
export function initialValues(mine: Review | null): ReviewFormValues {
  if (mine === null) return EMPTY_REVIEW_FORM;
  return {
    rating: mine.rating,
    text: mine.text,
    fit: mine.fit,
  };
}

/**
 * The server's answer as the form shows it: «неприпустимі слова» (422 REVIEW_TEXT_REJECTED)
 * and a too long / empty text under the text, a bad rating under the stars, 429 and anything
 * else once for the form.
 */
export function serverErrors(error: unknown): {
  fields: ReviewFormErrors;
  form: string | null;
} {
  const code = errorCodeOf(error);
  if (code === "REVIEW_TEXT_REJECTED") {
    return { fields: { text: messages.REVIEW_TEXT_REJECTED }, form: null };
  }
  if (code === "TOO_MANY_REQUESTS") return { fields: {}, form: t.tooMany };
  const fields = error instanceof ApiError ? error.fields : {};
  if (code === "VALIDATION_FAILED" && fields.text !== undefined) {
    return { fields: { text: t.textRequired }, form: null };
  }
  if (code === "VALIDATION_FAILED" && fields.rating !== undefined) {
    return { fields: { rating: t.ratingRequired }, form: null };
  }
  return { fields: {}, form: errorMessage(error) };
}

/**
 * One star of the form: «preview» (grey) up to the star under the pointer while it hovers,
 * else «on» (gold) up to the chosen rating, «empty» (beige) after it.
 */
export function starState(
  star: number,
  rating: number,
  hover: number,
): "preview" | "on" | "empty" {
  if (hover > 0) return star <= hover ? "preview" : "empty";
  return star <= rating ? "on" : "empty";
}

export interface ReviewFormViewProps {
  titleId: string;
  values: ReviewFormValues;
  errors: ReviewFormErrors;
  formError: string | null;
  /** The purchased size, shown read-only (the review takes it); null when unknown. */
  purchasedSize?: string | null;
  editing: boolean;
  busy: "save" | "delete" | null;
  confirmDelete: boolean;
  onChange: (values: ReviewFormValues) => void;
  onSubmit: () => void;
  onDelete: () => void;
  onClose: () => void;
  dialogRef?: Ref<HTMLDialogElement>;
  closeRef?: Ref<HTMLButtonElement>;
  starRefs?: (rating: number) => Ref<HTMLButtonElement>;
  /** The star under the pointer (0: none): the stars up to it turn grey as a preview. */
  hoverRating?: number;
  onHoverRating?: (rating: number) => void;
}

/**
 * The review form in a native <dialog>, without hooks (the tests read its markup): 5 stars as a
 * radiogroup (arrow keys, Home, End; one tab stop), «Ви купили розмір M», «Розмір підійшов?»
 * (optional: Маломірить / Точно / Великомірить as toggle buttons), the text with «N/1000»,
 * «Надіслати» and, for an own review, «Видалити» (asks once more).
 */
export function ReviewFormView({
  titleId,
  values,
  errors,
  formError,
  purchasedSize = null,
  editing,
  busy,
  confirmDelete,
  onChange,
  onSubmit,
  onDelete,
  onClose,
  dialogRef,
  closeRef,
  starRefs,
  hoverRating = 0,
  onHoverRating,
}: ReviewFormViewProps) {
  const ratingErrorId = `${titleId}-rating-error`;
  const textErrorId = `${titleId}-text-error`;
  const counterId = `${titleId}-counter`;
  const length = values.text.trim().length;

  function onStarKey(event: KeyboardEvent<HTMLButtonElement>) {
    const next = ratingForKey(values.rating, event.key);
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    onChange({ ...values, rating: next });
  }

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
            {editing ? t.editTitle : t.formTitle}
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
        <form
          className={styles.form}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <fieldset className={styles.field}>
            <legend className={styles.label} id={`${titleId}-rating`}>
              {t.ratingLabel}
            </legend>
            <div
              role="radiogroup"
              aria-labelledby={`${titleId}-rating`}
              aria-describedby={errors.rating ? ratingErrorId : undefined}
              aria-invalid={errors.rating ? true : undefined}
              className={styles.starGroup}
              onMouseLeave={() => onHoverRating?.(0)}
            >
              {[1, 2, 3, 4, 5].map((rating) => {
                const checked = values.rating === rating;
                // One tab stop: the chosen star, or the first one before a choice.
                const tabbable =
                  checked || (values.rating === 0 && rating === 1);
                return (
                  <button
                    key={rating}
                    ref={starRefs?.(rating)}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    aria-label={t.ratingStar(rating)}
                    tabIndex={tabbable ? 0 : -1}
                    className={styles.starButton}
                    data-state={starState(rating, values.rating, hoverRating)}
                    onMouseEnter={() => onHoverRating?.(rating)}
                    onClick={() => onChange({ ...values, rating })}
                    onKeyDown={onStarKey}
                  >
                    <Star />
                  </button>
                );
              })}
            </div>
            {errors.rating && (
              <p id={ratingErrorId} className={styles.error} role="alert">
                {errors.rating}
              </p>
            )}
          </fieldset>

          {purchasedSize !== null && purchasedSize !== "" && (
            <p className={styles.purchasedSize}>
              {t.purchasedSize(purchasedSize)}
            </p>
          )}

          <fieldset className={styles.field}>
            <legend className={styles.label}>
              {t.fitLabel}{" "}
              <span className={styles.optional}>({t.optional})</span>
            </legend>
            <div className={styles.fitButtons}>
              {FIT_ANSWERS.map((fit: ReviewFit) => (
                <button
                  key={fit}
                  type="button"
                  className={styles.sortButton}
                  aria-pressed={values.fit === fit}
                  onClick={() =>
                    onChange({
                      ...values,
                      fit: values.fit === fit ? null : fit,
                    })
                  }
                >
                  {t.fitAnswers[fit]}
                </button>
              ))}
            </div>
          </fieldset>

          <div className={styles.field}>
            <label className={styles.label} htmlFor={`${titleId}-text`}>
              {t.textLabel}
            </label>
            <textarea
              id={`${titleId}-text`}
              className={styles.textarea}
              value={values.text}
              maxLength={REVIEW_TEXT_MAX + 50}
              placeholder={t.textPlaceholder}
              aria-invalid={errors.text ? true : undefined}
              aria-describedby={
                errors.text ? `${textErrorId} ${counterId}` : counterId
              }
              onChange={(event) =>
                onChange({ ...values, text: event.target.value })
              }
            />
            <span id={counterId} className={styles.counter} aria-live="polite">
              {t.counter(length, REVIEW_TEXT_MAX)}
            </span>
            {errors.text && (
              <p id={textErrorId} className={styles.error} role="alert">
                {errors.text}
              </p>
            )}
          </div>

          {formError !== null && (
            <p className={styles.error} role="alert">
              {formError}
            </p>
          )}

          <div className={styles.formActions}>
            {editing && (
              <button
                type="button"
                className={styles.danger}
                disabled={busy !== null}
                onClick={onDelete}
              >
                {busy === "delete"
                  ? t.deleting
                  : confirmDelete
                    ? t.deleteConfirm
                    : t.delete}
              </button>
            )}
            <button type="submit" disabled={busy !== null}>
              {busy === "save" ? t.sending : t.submit}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}

/**
 * The review form of a product: writes (PUT …/reviews/mine) a new review or the buyer's own one,
 * deletes it, then refreshes the product's reviews. Mounted only while open.
 */
export function ReviewFormDialog({
  productId,
  purchasedSize = null,
  mine,
  onClose,
}: {
  productId: string;
  purchasedSize?: string | null;
  mine: Review | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const titleId = useId();
  const { dialogRef, focusRef } = useModal<HTMLButtonElement>();
  const stars = useRef<(HTMLButtonElement | null)[]>([]);
  const [values, setValues] = useState(() => initialValues(mine));
  const [errors, setErrors] = useState<ReviewFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [hoverRating, setHoverRating] = useState(0);

  const refresh = async (review: Review | null) => {
    queryClient.setQueryData(myReviewKey(productId), review);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: reviewsKey(productId) }),
      // «Що я можу оцінити»: «Мої замовлення» and the card's button.
      queryClient.invalidateQueries({ queryKey: reviewableKey }),
    ]);
  };
  const save = useMutation({
    mutationFn: () => putMyReview(productId, reviewRequest(values)),
    onSuccess: async (review) => {
      await refresh(review);
      onClose();
    },
    onError: (error) => {
      const shown = serverErrors(error);
      setErrors(shown.fields);
      setFormError(shown.form);
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteMyReview(productId),
    onSuccess: async () => {
      await refresh(null);
      onClose();
    },
    onError: (error) => setFormError(errorMessage(error)),
  });

  return (
    <ReviewFormView
      titleId={titleId}
      values={values}
      errors={errors}
      formError={formError}
      purchasedSize={purchasedSize ?? mine?.sizeLabel ?? null}
      editing={mine !== null}
      busy={save.isPending ? "save" : remove.isPending ? "delete" : null}
      confirmDelete={confirmDelete}
      dialogRef={dialogRef}
      closeRef={focusRef}
      starRefs={(rating) => (element) => {
        stars.current[rating] = element;
      }}
      hoverRating={hoverRating}
      onHoverRating={setHoverRating}
      onChange={(next) => {
        // The arrow keys move the focus with the choice (a radio group's one tab stop).
        if (next.rating !== values.rating) stars.current[next.rating]?.focus();
        setValues(next);
        setConfirmDelete(false);
      }}
      onSubmit={() => {
        const found = validateReview(values);
        setErrors(found);
        setFormError(null);
        if (Object.keys(found).length === 0) save.mutate();
      }}
      onDelete={() => {
        if (!confirmDelete) {
          setConfirmDelete(true);
          return;
        }
        remove.mutate();
      }}
      onClose={onClose}
    />
  );
}
