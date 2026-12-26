import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import type {
  ReturnSettings,
  ReturnSettingsRequest,
  ReturnShippingPayerSetting,
} from "../../api/types";
import { useCheckoutEnabled } from "../../shared/appConfig";
import styles from "../../shared/cart/shop.module.css";
import { errorMessage } from "../../shared/errors";
import { brandReturnsTexts as t } from "../../shared/messages";
import { getReturnSettings, putReturnSettings, returnSettingsKey } from "./api";
import { addressOf, emptyAddress, type AddressInputs } from "./logic";
import css from "./BrandReturns.module.css";

const PAYERS: readonly ReturnShippingPayerSetting[] = [
  "BUYER",
  "BRAND",
  "BRAND_IF_DEFECT",
];

/**
 * «Повернення» on /brand/profile (ADR-0034): who pays the return shipping and the Nova Poshta
 * branch the buyers send items back to. Only while checkout is on.
 */
export function ReturnSettingsPanel() {
  const enabled = useCheckoutEnabled();
  const settings = useQuery({
    queryKey: returnSettingsKey,
    queryFn: getReturnSettings,
    enabled,
  });
  if (!enabled || settings.data === undefined) return null;
  return <ReturnSettingsForm settings={settings.data} />;
}

function ReturnSettingsForm({ settings }: { settings: ReturnSettings }) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: putReturnSettings,
    onSuccess: (saved) => queryClient.setQueryData(returnSettingsKey, saved),
  });
  return (
    <ReturnSettingsView
      settings={settings}
      saving={save.isPending}
      saved={save.isSuccess}
      error={save.isError ? errorMessage(save.error) : null}
      onSave={(body) => save.mutate(body)}
    />
  );
}

/** The form (state inside; the tests render it in node). */
export function ReturnSettingsView({
  settings,
  saving,
  saved,
  error,
  onSave,
}: {
  settings: ReturnSettings;
  saving: boolean;
  saved: boolean;
  error: string | null;
  onSave: (body: ReturnSettingsRequest) => void;
}) {
  const id = useId();
  const [payer, setPayer] = useState(settings.returnShippingPayer);
  const [address, setAddress] = useState<AddressInputs>(
    settings.returnAddress ?? emptyAddress,
  );
  const [incomplete, setIncomplete] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = addressOf(address);
    setIncomplete(parsed === "incomplete");
    if (parsed === "incomplete") return;
    onSave({ returnShippingPayer: payer, returnAddress: parsed });
  };

  const field = (
    key: keyof AddressInputs,
    label: string,
    extra: { inputMode?: "tel"; placeholder?: string; autoComplete?: string },
  ) => (
    <label className={styles.field}>
      <span className={styles.label}>{label}</span>
      <input
        className={styles.input}
        value={address[key]}
        maxLength={key === "warehouse" ? 300 : key === "city" ? 200 : 100}
        {...extra}
        onChange={(e) => setAddress((a) => ({ ...a, [key]: e.target.value }))}
      />
    </label>
  );

  return (
    <section
      className={`${styles.page} ${styles.panel} ${css.settingsPanel}`}
      aria-labelledby={`${id}-title`}
    >
      <h2 id={`${id}-title`} className={styles.subtitle}>
        {t.settingsTitle}
      </h2>
      <p className={styles.muted}>{t.settingsIntro}</p>
      <form className={css.settings} onSubmit={submit} noValidate>
        <fieldset className={css.fieldset}>
          <legend className={css.legend}>{t.payerLegend}</legend>
          {PAYERS.map((option) => (
            <label key={option} className={css.radio}>
              <input
                type="radio"
                name={`${id}-payer`}
                value={option}
                checked={payer === option}
                onChange={() => setPayer(option)}
              />
              {t.payerOptions[option]}
            </label>
          ))}
        </fieldset>
        <fieldset className={css.fieldset}>
          <legend className={css.legend}>{t.addressLegend}</legend>
          <p className={styles.muted}>{t.addressHint}</p>
          <div className={css.address}>
            {field("city", t.city, { autoComplete: "address-level2" })}
            {field("warehouse", t.warehouse, {
              placeholder: t.warehousePlaceholder,
            })}
            {field("recipient", t.recipient, { autoComplete: "name" })}
            {field("phone", t.phone, { inputMode: "tel", autoComplete: "tel" })}
          </div>
          {incomplete && (
            <p role="alert" className={styles.fieldError}>
              {t.addressIncomplete}
            </p>
          )}
        </fieldset>
        {error !== null && (
          <p role="alert" className={styles.fieldError}>
            {error}
          </p>
        )}
        <div className={styles.actions}>
          <button type="submit" className={css.save} disabled={saving}>
            {saving ? t.saving : t.save}
          </button>
          {saved && !saving && (
            <span role="status" className={styles.muted}>
              {t.saved}
            </span>
          )}
        </div>
      </form>
    </section>
  );
}
