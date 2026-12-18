import {
  QueryClientContext,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useContext, useId, useState } from "react";
import { NavLink } from "react-router";
import { ApiError } from "../../api/client";
import type { ErrorCode, PaymentSettings } from "../../api/types";
import { useAppConfig, useCheckoutEnabled } from "../../shared/appConfig";
import { useDocumentTitle } from "../../shared/documentTitle";
import { useBlockingQuery } from "../../shared/HedgehogScreen/blockingLoad";
import { APP_LOCALE } from "../../shared/locale";
import { errorText, paymentSettingsTexts as t } from "../../shared/messages";
import { NotFoundPage } from "../../shared/NotFoundPage";
import {
  getPaymentSettings,
  paymentSettingsKey,
  putPaymentSettings,
  verifyPaymentKeys,
} from "./api";
import css from "./BrandPaymentsPage.module.css";
import {
  canVerify,
  formOf,
  requestOf,
  statusTone,
  type PaymentSettingsForm,
} from "./paymentSettings";

/** «Оплата» in the cabinet menu; nothing while checkout is off (ADR-0029, ADR-0033). */
export function BrandPaymentsNavLink() {
  if (useContext(QueryClientContext) === undefined) return null;
  return <BrandPaymentsNavLinkInner />;
}

function BrandPaymentsNavLinkInner() {
  if (!useCheckoutEnabled()) return null;
  return <NavLink to="/brand/payments">{t.navLabel}</NavLink>;
}

function codeOf(error: unknown): ErrorCode {
  return error instanceof ApiError ? error.code : "SERVICE_UNAVAILABLE";
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(APP_LOCALE, {
    timeZone: "Europe/Kyiv",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * /brand/payments (ADR-0033): the brand's own LiqPay keys (the private one only as a mask once
 * saved), the sandbox and COD switches, «Перевірити ключі» and where to find the keys.
 */
export function BrandPaymentsPage() {
  useDocumentTitle(`${t.title} — FULLA`);
  const config = useAppConfig();
  const enabled = config.data?.checkoutEnabled === true;
  const settings = useQuery({
    queryKey: paymentSettingsKey,
    queryFn: getPaymentSettings,
    enabled,
  });
  useBlockingQuery(settings);
  if (config.isPending) return <p role="status">{t.loading}</p>;
  if (!enabled) return <NotFoundPage />;
  if (settings.data === undefined) {
    return <p role="status">{t.loading}</p>;
  }
  return <PaymentsForm settings={settings.data} />;
}

function PaymentsForm({ settings }: { settings: PaymentSettings }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<PaymentSettingsForm>(() => formOf(settings));
  const [showKey, setShowKey] = useState(false);
  const [notice, setNotice] = useState<
    { kind: "ok"; text: string } | { kind: "error"; text: string } | null
  >(null);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<string, ErrorCode>>
  >({});
  const ids = {
    publicKey: useId(),
    privateKey: useId(),
    privateHint: useId(),
    sandbox: useId(),
    cod: useId(),
  };

  const save = useMutation({
    mutationFn: () => putPaymentSettings(requestOf(form)),
    onSuccess: (saved) => {
      queryClient.setQueryData(paymentSettingsKey, saved);
      // A saved key never comes back: the field is empty again.
      setForm((current) => ({ ...current, privateKey: "" }));
      setFieldErrors({});
      setNotice({ kind: "ok", text: t.saved });
    },
    onError: (error) => {
      setFieldErrors(error instanceof ApiError ? error.fields : {});
      setNotice({ kind: "error", text: errorText(codeOf(error)) });
    },
  });
  const verify = useMutation({
    mutationFn: verifyPaymentKeys,
    onSuccess: (saved) => {
      queryClient.setQueryData(paymentSettingsKey, saved);
      setNotice({ kind: "ok", text: t.status.VERIFIED });
    },
    onError: async (error) => {
      setNotice({ kind: "error", text: errorText(codeOf(error)) });
      // A refused check is saved as «Помилка».
      await queryClient.invalidateQueries({ queryKey: paymentSettingsKey });
    },
  });
  const busy = save.isPending || verify.isPending;
  const update = (patch: Partial<PaymentSettingsForm>) => {
    setForm((current) => ({ ...current, ...patch }));
    setNotice(null);
  };

  return (
    <section className={css.page} aria-labelledby="payments-title">
      <header className={css.head}>
        <h1 id="payments-title" className={css.title}>
          {t.title}
        </h1>
        <p className={css.lead}>{t.lead}</p>
      </header>

      <div className={css.layout}>
        <div className={css.main}>
          <StatusCard settings={settings} />

          <form
            className={css.card}
            onSubmit={(event) => {
              event.preventDefault();
              save.mutate();
            }}
            noValidate
          >
            <div className={css.field}>
              <label htmlFor={ids.publicKey} className={css.label}>
                {t.publicKey}
              </label>
              <input
                id={ids.publicKey}
                className={css.input}
                value={form.publicKey}
                autoComplete="off"
                spellCheck={false}
                placeholder="sandbox_i00000000000"
                aria-invalid={fieldErrors.publicKey !== undefined}
                onChange={(event) => update({ publicKey: event.target.value })}
              />
              {fieldErrors.publicKey !== undefined && (
                <p className={css.fieldError}>
                  {errorText(fieldErrors.publicKey)}
                </p>
              )}
            </div>

            <div className={css.field}>
              <label htmlFor={ids.privateKey} className={css.label}>
                {t.privateKey}
              </label>
              <div className={css.secret}>
                <input
                  id={ids.privateKey}
                  className={css.input}
                  type={showKey ? "text" : "password"}
                  value={form.privateKey}
                  autoComplete="new-password"
                  spellCheck={false}
                  placeholder={settings.privateKeyMask ?? ""}
                  aria-describedby={ids.privateHint}
                  aria-invalid={fieldErrors.privateKey !== undefined}
                  onChange={(event) =>
                    update({ privateKey: event.target.value })
                  }
                />
                <button
                  type="button"
                  className={css.reveal}
                  aria-pressed={showKey}
                  aria-controls={ids.privateKey}
                  onClick={() => setShowKey((v) => !v)}
                >
                  {showKey ? t.hideKey : t.showKey}
                </button>
              </div>
              <p id={ids.privateHint} className={css.hint}>
                {settings.privateKeyMask
                  ? t.privateKeySaved(settings.privateKeyMask)
                  : t.privateKeyHint}
              </p>
              {fieldErrors.privateKey !== undefined && (
                <p className={css.fieldError}>
                  {errorText(fieldErrors.privateKey)}
                </p>
              )}
            </div>

            <Switch
              id={ids.sandbox}
              label={t.sandbox}
              hint={t.sandboxHint}
              checked={form.sandbox}
              onChange={(sandbox) => update({ sandbox })}
            />
            <Switch
              id={ids.cod}
              label={t.cod}
              hint={t.codHint}
              checked={form.codEnabled}
              onChange={(codEnabled) => update({ codEnabled })}
            />

            <div className={css.actions}>
              <button type="submit" className={css.primary} disabled={busy}>
                {save.isPending ? t.saving : t.save}
              </button>
              <button
                type="button"
                className={css.secondary}
                disabled={busy || !canVerify(settings)}
                title={canVerify(settings) ? undefined : t.verifyFirst}
                onClick={() => verify.mutate()}
              >
                {verify.isPending ? t.verifying : t.verify}
              </button>
            </div>
            <p
              className={notice?.kind === "error" ? css.error : css.ok}
              role={notice?.kind === "error" ? "alert" : "status"}
            >
              {notice?.text ?? ""}
            </p>
          </form>
        </div>

        <aside
          className={`${css.card} ${css.howTo}`}
          aria-labelledby="how-title"
        >
          <h2 id="how-title" className={css.subtitle}>
            {t.howTitle}
          </h2>
          <ol className={css.steps}>
            {t.howSteps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <p className={css.hint}>{t.howNote}</p>
          <p className={css.hint}>{t.refundsNote}</p>
        </aside>
      </div>
    </section>
  );
}

/** The status, what buyers can choose now, and when the keys were checked. */
export function StatusCard({ settings }: { settings: PaymentSettings }) {
  const tone = statusTone(settings.status);
  const ready = settings.cardPayments || settings.codEnabled;
  return (
    <div className={css.card}>
      <div className={css.statusRow}>
        <span className={css.label}>{t.statusLabel}</span>
        <span className={css.badge} data-tone={tone}>
          {t.status[settings.status]}
        </span>
        {settings.verifiedAt && settings.status === "VERIFIED" && (
          <span className={css.hint}>
            {t.verifiedAt(formatDateTime(settings.verifiedAt))}
          </span>
        )}
      </div>
      <dl className={css.methods}>
        <dt className={css.hint}>{t.methodsTitle}</dt>
        <dd>
          <span className={css.method} data-on={settings.cardPayments}>
            {t.methodCard}: {settings.cardPayments ? t.methodOn : t.methodOff}
          </span>
          <span className={css.method} data-on={settings.codEnabled}>
            {t.methodCod}: {settings.codEnabled ? t.methodOn : t.methodOff}
          </span>
        </dd>
      </dl>
      {!ready && <p className={css.warning}>{t.notReady}</p>}
      {settings.cardPayments && settings.status !== "VERIFIED" && (
        <p className={css.hint}>{t.devFake}</p>
      )}
    </div>
  );
}

function Switch({
  id,
  label,
  hint,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className={css.switchRow}>
      <input
        id={id}
        type="checkbox"
        role="switch"
        className={css.switch}
        checked={checked}
        aria-describedby={`${id}-hint`}
        onChange={(event) => onChange(event.target.checked)}
      />
      <label htmlFor={id} className={css.switchLabel}>
        <span className={css.label}>{label}</span>
        <span id={`${id}-hint`} className={css.hint}>
          {hint}
        </span>
      </label>
    </div>
  );
}
