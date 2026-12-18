import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import type { ReturnOptions, ReturnReason, ReturnType } from "../../api/types";
import { formatOrderDate } from "../../shared/cart/OrderDetailsView";
import { errorMessage } from "../../shared/errors";
import { CameraIcon, CloseIcon } from "../../shared/icons";
import { returnsTexts as t } from "../../shared/messages";
import { formatPrice } from "../../shared/price";
import {
  createReturn,
  eligibleReturnsKey,
  getReturnOptions,
  returnsKey,
} from "./api";
import {
  emptyReturnForm,
  estimatedRefund,
  MAX_COMMENT,
  MAX_PHOTOS,
  PHOTO_TYPES,
  RETURN_REASONS,
  returnFormProblems,
  shippingPayerFor,
  toCreateRequest,
  type ReturnFormField,
  type ReturnFormState,
} from "./logic";
import styles from "./Returns.module.css";

/** The form of one brand order: loads its options, sends the request, opens it. */
export function ReturnForm({ brandOrderId }: { brandOrderId: string }) {
  const options = useQuery({
    queryKey: ["returns", "options", brandOrderId],
    queryFn: () => getReturnOptions(brandOrderId),
    retry: false,
  });
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const send = useMutation({
    mutationFn: ({ form, photos }: { form: ReturnFormState; photos: File[] }) =>
      createReturn(toCreateRequest(brandOrderId, form), photos),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: returnsKey });
      void queryClient.invalidateQueries({ queryKey: eligibleReturnsKey });
      void queryClient.invalidateQueries({ queryKey: ["my-orders"] });
      void navigate(`/returns/${encodeURIComponent(created.id)}`);
    },
  });

  if (options.isError)
    return (
      <div className={styles.card}>
        <p role="alert" className={styles.error}>
          {errorMessage(options.error)}
        </p>
        <OtherOrderLink />
      </div>
    );
  if (options.data === undefined) return <p role="status">{t.loading}</p>;
  return (
    <ReturnFormView
      options={options.data}
      sending={send.isPending}
      error={send.isError ? errorMessage(send.error) : null}
      onSubmit={(form, photos) => send.mutate({ form, photos })}
    />
  );
}

function OtherOrderLink() {
  return (
    <Link to="/returns?step=pick" className={styles.link}>
      {t.otherOrder}
    </Link>
  );
}

const PROBLEM_TEXT = {
  pickItem: t.pickItem,
  pickExchange: t.pickExchange,
  pickReason: t.pickReason,
  commentTooLong: t.commentTooLong,
  photosRequired: t.photosRequired,
  tooManyPhotos: t.tooManyPhotos,
} as const;

/** The form itself (state inside, data and sending outside; the tests render it in node). */
export function ReturnFormView({
  options,
  sending,
  error,
  onSubmit,
  initial = emptyReturnForm,
}: {
  options: ReturnOptions;
  sending: boolean;
  /** The server's refusal, already in words. */
  error: string | null;
  onSubmit: (form: ReturnFormState, photos: File[]) => void;
  initial?: ReturnFormState;
}) {
  const id = useId();
  const [form, setForm] = useState<ReturnFormState>(initial);
  const [photos, setPhotos] = useState<File[]>([]);
  // Problems are shown after the first «Надіслати заявку», then follow every change.
  const [tried, setTried] = useState(false);
  const state = { ...form, photoCount: photos.length };
  const problems = tried ? returnFormProblems(state, options) : {};
  const lines = options.items.filter((line) => line.returnableQuantity > 0);
  const payer = shippingPayerFor(options, form.reason);
  const refund = estimatedRefund(state, options);
  const photoRequired =
    form.reason !== null && options.photoRequiredFor.includes(form.reason);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(returnFormProblems(state, options)).length > 0) return;
    onSubmit(state, photos);
  };

  const toggle = (orderItemId: string, on: boolean) =>
    setForm((f) => {
      const selected = { ...f.selected };
      if (on) selected[orderItemId] = 1;
      else delete selected[orderItemId];
      return { ...f, selected };
    });

  const problem = (field: ReturnFormField) => {
    const key = problems[field];
    return key === undefined ? null : (
      <p className={styles.error} id={`${id}-${field}`}>
        {PROBLEM_TEXT[key]}
      </p>
    );
  };

  return (
    <form
      className={`${styles.card} ${styles.form}`}
      onSubmit={submit}
      noValidate
    >
      <div>
        <h2 className={styles.subtitle}>
          {t.formTitle(options.orderNumber, options.brandName)}
        </h2>
        {options.deadline != null && (
          <p className={styles.muted}>
            {t.until(formatOrderDate(options.deadline))}
          </p>
        )}
        <OtherOrderLink />
      </div>

      {!options.open ? (
        <p className={styles.text}>{t.closed}</p>
      ) : lines.length === 0 ? (
        <p className={styles.text}>{t.nothingLeft}</p>
      ) : (
        <>
          <fieldset
            className={styles.fieldset}
            aria-describedby={problems.items ? `${id}-items` : undefined}
          >
            <legend className={styles.legend}>{t.itemsLegend}</legend>
            {lines.map((line) => {
              const quantity = form.selected[line.orderItemId];
              const checked = quantity !== undefined;
              return (
                <div key={line.orderItemId} className={styles.item}>
                  <label className={styles.check}>
                    <input
                      type="checkbox"
                      checked={checked}
                      aria-label={line.productName}
                      onChange={(e) =>
                        toggle(line.orderItemId, e.target.checked)
                      }
                    />
                  </label>
                  {line.photoUrl != null ? (
                    <img src={line.photoUrl} alt="" className={styles.thumb} />
                  ) : (
                    <span className={styles.thumb} aria-hidden="true" />
                  )}
                  <div className={styles.itemBody}>
                    <span className={styles.strong}>{line.productName}</span>
                    <span className={styles.muted}>
                      {[line.size, line.color].filter(Boolean).join(" · ")} ·{" "}
                      {formatPrice(line.unitPriceUah)}
                    </span>
                    {checked && line.returnableQuantity > 1 && (
                      <div className={styles.subfields}>
                        <label className={styles.label}>
                          {t.quantity}
                          <select
                            className={styles.field}
                            value={quantity}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                selected: {
                                  ...f.selected,
                                  [line.orderItemId]: Number(e.target.value),
                                },
                              }))
                            }
                          >
                            {Array.from(
                              { length: line.returnableQuantity },
                              (_, i) => i + 1,
                            ).map((n) => (
                              <option key={n} value={n}>
                                {n}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    )}
                    {checked && form.type === "EXCHANGE" && (
                      <ExchangeChoices
                        name={`${id}-exchange-${line.orderItemId}`}
                        options={line.exchangeOptions}
                        value={form.exchange[line.orderItemId]}
                        onChange={(variantId) =>
                          setForm((f) => ({
                            ...f,
                            exchange: {
                              ...f.exchange,
                              [line.orderItemId]: variantId,
                            },
                          }))
                        }
                      />
                    )}
                  </div>
                </div>
              );
            })}
            {problem("items")}
            {problem("exchange")}
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>{t.typeLegend}</legend>
            <div className={styles.segments}>
              {(
                ["RETURN", "EXCHANGE"] as const satisfies readonly ReturnType[]
              ).map((type) => (
                <label key={type} className={styles.segment}>
                  <input
                    type="radio"
                    name={`${id}-type`}
                    value={type}
                    checked={form.type === type}
                    onChange={() => setForm((f) => ({ ...f, type }))}
                  />
                  <span>{t.types[type]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>{t.reasonLegend}</legend>
            <div className={styles.choices}>
              {RETURN_REASONS.map((reason: ReturnReason) => (
                <label key={reason} className={styles.choice}>
                  <input
                    type="radio"
                    name={`${id}-reason`}
                    value={reason}
                    checked={form.reason === reason}
                    onChange={() => setForm((f) => ({ ...f, reason }))}
                  />
                  {t.reasons[reason]}
                </label>
              ))}
            </div>
            {problem("reason")}
          </fieldset>

          <label className={styles.label}>
            <span className={styles.row}>
              <span>
                {t.comment}{" "}
                <span className={styles.muted}>({t.commentOptional})</span>
              </span>
              <span className={styles.muted}>
                {t.commentCount(form.comment.length, MAX_COMMENT)}
              </span>
            </span>
            <textarea
              className={styles.textarea}
              value={form.comment}
              maxLength={MAX_COMMENT}
              onChange={(e) =>
                setForm((f) => ({ ...f, comment: e.target.value }))
              }
            />
          </label>
          {problem("comment")}

          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>{t.photos}</legend>
            <p className={styles.muted}>
              {photoRequired ? t.photosRequired : t.photosHint}
            </p>
            {photos.length > 0 && (
              <ul className={styles.photos}>
                {photos.map((photo, index) => (
                  <li key={`${photo.name}-${index}`} className={styles.photo}>
                    <span className={styles.photoName}>{photo.name}</span>
                    <button
                      type="button"
                      className={styles.remove}
                      aria-label={t.removePhoto(photo.name)}
                      title={t.removePhoto(photo.name)}
                      onClick={() =>
                        setPhotos((list) => list.filter((_, i) => i !== index))
                      }
                    >
                      <CloseIcon className={styles.icon} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {photos.length < MAX_PHOTOS && (
              <div>
                <input
                  id={`${id}-photos`}
                  className={styles.fileInput}
                  type="file"
                  accept={PHOTO_TYPES}
                  multiple
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    setPhotos((list) =>
                      [...list, ...files].slice(0, MAX_PHOTOS),
                    );
                    e.target.value = "";
                  }}
                />
                <label htmlFor={`${id}-photos`} className={styles.secondary}>
                  <CameraIcon className={styles.icon} />
                  {t.addPhoto}
                </label>
              </div>
            )}
            {problem("photos")}
          </fieldset>

          <p className={styles.payer} role="note">
            {t.payerLine(
              payer === null
                ? t.payerBySetting[options.returnShippingPayer]
                : t.payer[payer],
            )}
          </p>
          {form.type === "RETURN" && refund > 0 && (
            <div>
              <p className={styles.text}>{t.refundLine(formatPrice(refund))}</p>
              <p className={styles.muted}>{t.refundNote}</p>
            </div>
          )}

          {error !== null && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          <button type="submit" className={styles.primary} disabled={sending}>
            {sending ? t.sending : t.submit}
          </button>
        </>
      )}
    </form>
  );
}

/** «Обміняти на»: other sizes / colours of the same product in stock. */
function ExchangeChoices({
  name,
  options,
  value,
  onChange,
}: {
  name: string;
  options: ReturnOptions["items"][number]["exchangeOptions"];
  value: string | undefined;
  onChange: (variantId: string) => void;
}) {
  if (options.length === 0)
    return <p className={styles.muted}>{t.exchangeNone}</p>;
  return (
    <fieldset className={styles.fieldset}>
      <legend className={styles.muted}>{t.exchangeTo}</legend>
      <div className={styles.choices}>
        {options.map((option) => (
          <label key={option.variantId} className={styles.choice}>
            <input
              type="radio"
              name={name}
              value={option.variantId}
              checked={value === option.variantId}
              onChange={() => onChange(option.variantId)}
            />
            {[option.size, option.color].filter(Boolean).join(" · ")}
            {option.stock != null && option.stock <= 3 && (
              <span className={styles.muted}>
                {t.exchangeLeft(option.stock)}
              </span>
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
