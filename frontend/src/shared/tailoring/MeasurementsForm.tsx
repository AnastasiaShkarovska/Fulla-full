import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { MeasurementKey, MeasurementValues } from "../../api/types";
import { ApiError } from "../../api/client";
import { errorText, tailoringTexts as t } from "../messages";
import { MeasureGuide } from "./MeasureGuide";
import {
  MAX_MEASUREMENT_COMMENT,
  canPrefill,
  measurementErrors,
  orderedKeys,
  rangeOf,
  toDraft,
  toValues,
  type MeasurementDraft,
} from "./measurements";
import styles from "./Tailoring.module.css";

export interface MeasurementsSubmit {
  measurements: MeasurementValues;
  comment: string;
  saveToProfile: boolean;
}

export interface MeasurementsFormProps {
  /** The fields to show: the brand's required measurements («Мої мірки»: all of them). */
  keys: readonly MeasurementKey[];
  /** Every field must be filled (a card's line); «Мої мірки» asks only for valid ones. */
  allRequired?: boolean;
  /** The line's own measurements («Змінити»): they win over the saved ones. */
  initial?: MeasurementValues;
  initialComment?: string;
  /** The buyer's saved measurements: fill the empty fields («Підставили…»). */
  saved?: MeasurementValues;
  /** «Коментар для бренду» (not in «Мої мірки»). */
  withComment?: boolean;
  /** «Зберегти мірки в профілі…»: only for a logged-in buyer; on by default. */
  offerSave?: boolean;
  /** «Як правильно виміряти» above the fields. */
  withGuide?: boolean;
  submitLabel: string;
  pendingLabel: string;
  pending: boolean;
  /** The last refused request: its field errors go under their fields. */
  error?: unknown;
  onSubmit: (input: MeasurementsSubmit) => void;
  /** Extra actions beside the submit («Скасувати»). */
  secondary?: ReactNode;
}

/**
 * The measurement fields of «Пошиття під мірки»: the card's panel, «Змінити» in the cart and
 * «Мої мірки» use it. Numeric fields in cm with their range under the label, an error under a
 * field (aria-describedby, aria-invalid), first shown on leaving the field or on submit.
 */
export function MeasurementsForm({
  keys,
  allRequired = true,
  initial,
  initialComment = "",
  saved,
  withComment = false,
  offerSave = false,
  withGuide = false,
  submitLabel,
  pendingLabel,
  pending,
  error,
  onSubmit,
  secondary,
}: MeasurementsFormProps) {
  const ordered = orderedKeys(keys);
  const fromLine = initial !== undefined && canPrefill(ordered, initial);
  const prefilled = !fromLine && canPrefill(ordered, saved);
  const [draft, setDraft] = useState<MeasurementDraft>(() =>
    toDraft(ordered, fromLine ? initial : saved),
  );
  const [comment, setComment] = useState(initialComment);
  const [save, setSave] = useState(true);
  const [touched, setTouched] = useState<Partial<Record<string, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const guideRef = useRef<HTMLButtonElement>(null);
  const formId = useId();

  const errors = measurementErrors(ordered, draft, comment, allRequired);
  const serverFields = error instanceof ApiError ? error.fields : {};
  const fieldError = (key: MeasurementKey): string | null => {
    const local = errors[key];
    if (local !== undefined && (submitted || touched[key] === true)) {
      return local;
    }
    if (serverFields[`measurements.${key}`] !== undefined) {
      const { min, max } = rangeOf(key);
      return t.outOfRange(min, max);
    }
    return null;
  };
  const commentError =
    errors.comment ??
    (serverFields.measurementComment !== undefined ? t.commentTooLong : null);
  const nothing =
    !allRequired && Object.keys(toValues(ordered, draft)).length === 0;
  const topError =
    error === undefined || error === null
      ? null
      : error instanceof ApiError
        ? errorText(error.code)
        : errorText("SERVICE_UNAVAILABLE");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setSubmitted(true);
    if (Object.keys(errors).length > 0 || nothing || pending) return;
    onSubmit({
      measurements: toValues(ordered, draft),
      comment: comment.trim(),
      saveToProfile: offerSave && save,
    });
  };

  return (
    <form className={styles.form} noValidate onSubmit={submit}>
      {withGuide && (
        <>
          <button
            ref={guideRef}
            type="button"
            className={styles.guideLink}
            aria-haspopup="dialog"
            onClick={() => setGuideOpen(true)}
          >
            {t.howToMeasure}
          </button>
          <MeasureGuide
            keys={ordered}
            open={guideOpen}
            onClose={() => setGuideOpen(false)}
            opener={guideRef}
          />
        </>
      )}
      {prefilled && (
        <p className={styles.prefilled} role="status">
          {t.prefilled}
        </p>
      )}
      <div className={styles.fields}>
        {ordered.map((key) => {
          const id = `${formId}-${key}`;
          const { min, max } = rangeOf(key);
          const message = fieldError(key);
          return (
            <div key={key} className={styles.field}>
              <label htmlFor={id} className={styles.label}>
                {t.labels[key]}
              </label>
              <div className={styles.inputRow}>
                <input
                  id={id}
                  name={key}
                  className={styles.input}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  required={allRequired}
                  value={draft[key] ?? ""}
                  aria-invalid={message !== null}
                  aria-describedby={`${id}-hint${message !== null ? ` ${id}-error` : ""}`}
                  data-measurement={key}
                  onChange={(event) =>
                    setDraft({ ...draft, [key]: event.target.value })
                  }
                  onBlur={() => setTouched({ ...touched, [key]: true })}
                />
                <span className={styles.unit} aria-hidden="true">
                  {t.cm}
                </span>
              </div>
              <span id={`${id}-hint`} className={styles.hint}>
                {t.range(min, max)}
              </span>
              {message !== null && (
                <span id={`${id}-error`} className={styles.error}>
                  {message}
                </span>
              )}
            </div>
          );
        })}
      </div>
      {withComment && (
        <div className={styles.field}>
          <label htmlFor={`${formId}-comment`} className={styles.label}>
            {t.comment}
          </label>
          <textarea
            id={`${formId}-comment`}
            className={styles.textarea}
            rows={2}
            maxLength={MAX_MEASUREMENT_COMMENT + 50}
            value={comment}
            aria-invalid={commentError !== null}
            aria-describedby={`${formId}-comment-hint${commentError !== null ? ` ${formId}-comment-error` : ""}`}
            onChange={(event) => setComment(event.target.value)}
          />
          <span id={`${formId}-comment-hint`} className={styles.hint}>
            {t.commentHint}
          </span>
          {commentError !== null && (
            <span id={`${formId}-comment-error`} className={styles.error}>
              {commentError}
            </span>
          )}
        </div>
      )}
      {offerSave && (
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={save}
            onChange={(event) => setSave(event.target.checked)}
          />
          <span>{t.saveToProfile}</span>
        </label>
      )}
      {submitted && nothing && (
        <p className={styles.error} role="alert">
          {t.myAtLeastOne}
        </p>
      )}
      {topError !== null && (
        <p className={styles.error} role="alert">
          {topError}
        </p>
      )}
      <div className={styles.actions}>
        <button
          type="submit"
          className={styles.primary}
          disabled={pending}
          data-tailor-submit=""
        >
          {pending ? pendingLabel : submitLabel}
        </button>
        {secondary}
      </div>
    </form>
  );
}
