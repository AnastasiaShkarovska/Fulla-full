import {
  QueryClientContext,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useContext, useId, useState } from "react";
import { ApiError } from "../../api/client";
import type { MeasurementKey, TailoringSettings } from "../../api/types";
import { useCheckoutEnabled } from "../../shared/appConfig";
import styles from "../../shared/cart/shop.module.css";
import { errorText, tailoringTexts as t } from "../../shared/messages";
import { MEASUREMENTS, rangeOf } from "../../shared/tailoring/measurements";
import {
  getTailoring,
  saveTailoring,
  tailoringKey,
} from "../../shared/tailoring/tailoringApi";
import css from "./TailoringEditor.module.css";

/** The form's state: the numbers as typed. */
export interface TailoringDraft {
  enabled: boolean;
  surcharge: string;
  minDays: string;
  maxDays: string;
  required: MeasurementKey[];
}

export function toDraft(settings: TailoringSettings): TailoringDraft {
  return {
    enabled: settings.enabled,
    surcharge: String(settings.surchargeUah),
    minDays:
      settings.leadTimeMinDays === null ? "" : String(settings.leadTimeMinDays),
    maxDays:
      settings.leadTimeMaxDays === null ? "" : String(settings.leadTimeMaxDays),
    required: settings.requiredMeasurements,
  };
}

const whole = (text: string): number | null =>
  /^\d{1,7}$/.test(text.trim()) ? Number(text.trim()) : null;

/**
 * The same rules as the server (VariantService.validateTailoring): surcharge 0–1 000 000;
 * when on, the days 1–365 with «від» ≤ «до» and at least one measurement.
 */
export function tailoringErrors(
  draft: TailoringDraft,
): Partial<Record<"surcharge" | "days" | "required", string>> {
  const errors: Partial<Record<"surcharge" | "days" | "required", string>> = {};
  const surcharge = whole(draft.surcharge === "" ? "0" : draft.surcharge);
  if (surcharge === null || surcharge > 1_000_000) {
    errors.surcharge = t.cabinetSurchargeInvalid;
  }
  const min = whole(draft.minDays);
  const max = whole(draft.maxDays);
  const daysGiven = draft.minDays.trim() !== "" || draft.maxDays.trim() !== "";
  if (draft.enabled || daysGiven) {
    if (min === null || max === null || min < 1 || max > 365 || min > max) {
      errors.days = t.cabinetLeadInvalid;
    }
  }
  if (draft.enabled && draft.required.length === 0) {
    errors.required = t.cabinetMeasurementsInvalid;
  }
  return errors;
}

export function toSettings(draft: TailoringDraft): TailoringSettings {
  return {
    enabled: draft.enabled,
    surchargeUah: whole(draft.surcharge === "" ? "0" : draft.surcharge) ?? 0,
    leadTimeMinDays: whole(draft.minDays),
    leadTimeMaxDays: whole(draft.maxDays),
    requiredMeasurements: MEASUREMENTS.map((m) => m.key).filter((k) =>
      draft.required.includes(k),
    ),
  };
}

/**
 * «Пошиття під мірки» on the brand's card page (api.md §2.8): «Можна пошити під мірки
 * покупця», the surcharge, the days «від–до», the measurements to ask. For Draft and Published
 * cards alike (not part of the swiped card). Hidden while checkout is off.
 */
export function TailoringEditor({ productId }: { productId: string }) {
  if (useContext(QueryClientContext) === undefined) return null;
  return <TailoringEditorInner productId={productId} />;
}

function TailoringEditorInner({ productId }: { productId: string }) {
  const enabled = useCheckoutEnabled();
  const client = useQueryClient();
  const settings = useQuery({
    queryKey: tailoringKey(productId),
    queryFn: () => getTailoring(productId),
    enabled,
  });
  if (!enabled || settings.data === undefined) return null;
  return (
    <TailoringForm
      key={productId}
      initial={toDraft(settings.data)}
      save={(body) => saveTailoring(productId, body)}
      onSaved={(data) => {
        client.setQueryData(tailoringKey(productId), data);
        // The card's «Під мої мірки» follows at once.
        void client.invalidateQueries({ queryKey: ["variants", productId] });
      }}
    />
  );
}

function TailoringForm({
  initial,
  save,
  onSaved,
}: {
  initial: TailoringDraft;
  save: (body: TailoringSettings) => Promise<TailoringSettings>;
  onSaved: (data: TailoringSettings) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [submitted, setSubmitted] = useState(false);
  const mutation = useMutation({
    mutationFn: save,
    onSuccess: (data) => {
      onSaved(data);
      setDraft(toDraft(data));
      setSubmitted(false);
    },
  });
  const errors = tailoringErrors(draft);
  const update = (patch: Partial<TailoringDraft>) => {
    mutation.reset();
    setDraft({ ...draft, ...patch });
  };
  return (
    <TailoringFormView
      draft={draft}
      errors={submitted ? errors : {}}
      saving={mutation.isPending}
      saved={mutation.isSuccess}
      serverError={
        mutation.error instanceof ApiError
          ? errorText(mutation.error.code)
          : mutation.error
            ? errorText("SERVICE_UNAVAILABLE")
            : null
      }
      update={update}
      onSubmit={() => {
        setSubmitted(true);
        if (Object.keys(errors).length > 0) return;
        mutation.mutate(toSettings(draft));
      }}
    />
  );
}

/** Hook-free markup apart from ids (the tests render it in node). */
export function TailoringFormView({
  draft,
  errors,
  saving,
  saved,
  serverError,
  update,
  onSubmit,
}: {
  draft: TailoringDraft;
  errors: ReturnType<typeof tailoringErrors>;
  saving: boolean;
  saved: boolean;
  serverError: string | null;
  update: (patch: Partial<TailoringDraft>) => void;
  onSubmit: () => void;
}) {
  const id = useId();
  return (
    <section
      className={styles.panel}
      aria-labelledby={`${id}-title`}
      data-tailoring-editor=""
    >
      <h2 id={`${id}-title`} className={styles.subtitle}>
        {t.cabinetTitle}
      </h2>
      <form
        className={css.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <label className={css.toggle}>
          <input
            type="checkbox"
            role="switch"
            checked={draft.enabled}
            onChange={(event) => update({ enabled: event.target.checked })}
            data-tailoring-enabled=""
          />
          <span>{t.cabinetEnabled}</span>
        </label>
        <div className={css.row}>
          <div className={styles.field}>
            <label htmlFor={`${id}-surcharge`} className={styles.label}>
              {t.cabinetSurcharge}
            </label>
            <input
              id={`${id}-surcharge`}
              className={styles.input}
              inputMode="numeric"
              value={draft.surcharge}
              aria-invalid={errors.surcharge !== undefined}
              aria-describedby={
                errors.surcharge !== undefined
                  ? `${id}-surcharge-error`
                  : undefined
              }
              onChange={(event) => update({ surcharge: event.target.value })}
            />
            {errors.surcharge !== undefined && (
              <span id={`${id}-surcharge-error`} className={styles.fieldError}>
                {errors.surcharge}
              </span>
            )}
          </div>
          <fieldset
            className={css.days}
            aria-describedby={
              errors.days !== undefined ? `${id}-days-error` : undefined
            }
          >
            <legend className={styles.label}>{t.cabinetLeadTime}</legend>
            <div className={css.daysInputs}>
              <label className={css.inline}>
                <span>{t.cabinetFrom}</span>
                <input
                  className={styles.input}
                  inputMode="numeric"
                  value={draft.minDays}
                  aria-invalid={errors.days !== undefined}
                  onChange={(event) => update({ minDays: event.target.value })}
                />
              </label>
              <label className={css.inline}>
                <span>{t.cabinetTo}</span>
                <input
                  className={styles.input}
                  inputMode="numeric"
                  value={draft.maxDays}
                  aria-invalid={errors.days !== undefined}
                  onChange={(event) => update({ maxDays: event.target.value })}
                />
              </label>
            </div>
            {errors.days !== undefined && (
              <span id={`${id}-days-error`} className={styles.fieldError}>
                {errors.days}
              </span>
            )}
          </fieldset>
        </div>
        <fieldset
          className={css.measurements}
          aria-describedby={`${id}-hint${errors.required !== undefined ? ` ${id}-required-error` : ""}`}
        >
          <legend className={styles.label}>{t.cabinetMeasurements}</legend>
          <p id={`${id}-hint`} className={styles.muted}>
            {t.cabinetHint}
          </p>
          <div className={css.checks}>
            {MEASUREMENTS.map((m) => (
              <label key={m.key} className={css.check}>
                <input
                  type="checkbox"
                  checked={draft.required.includes(m.key)}
                  data-measurement={m.key}
                  onChange={(event) =>
                    update({
                      required: event.target.checked
                        ? [...draft.required, m.key]
                        : draft.required.filter((k) => k !== m.key),
                    })
                  }
                />
                <span>
                  {t.labels[m.key]}{" "}
                  <span className={styles.muted}>
                    ({t.range(rangeOf(m.key).min, rangeOf(m.key).max)})
                  </span>
                </span>
              </label>
            ))}
          </div>
          {errors.required !== undefined && (
            <span id={`${id}-required-error`} className={styles.fieldError}>
              {errors.required}
            </span>
          )}
        </fieldset>
        <div className={styles.actions}>
          <button type="submit" className={styles.primary} disabled={saving}>
            {saving ? t.cabinetSaving : t.cabinetSave}
          </button>
        </div>
        {saved && <p role="status">{t.cabinetSaved}</p>}
        {serverError !== null && (
          <p className={styles.problem} role="alert">
            {serverError}
          </p>
        )}
      </form>
    </section>
  );
}
