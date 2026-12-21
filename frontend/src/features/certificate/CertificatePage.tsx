import { useQuery } from "@tanstack/react-query";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type Ref,
} from "react";
import { getBrands } from "../../api/client";
import hedgehogIcon from "../../assets/brand/fulla-hedgehog-icon.png";
import { brandsQueryKey } from "../catalog/BrandTiles";
import { useDocumentTitle } from "../../shared/documentTitle";
import { CheckIcon } from "../../shared/icons";
import { certificateTexts as t } from "../../shared/messages";
import {
  handleCancelEvent,
  isBackdropClick,
  openModal,
} from "../../shared/modalControl";
import {
  CERTIFICATE_AMOUNTS_UAH,
  DEFAULT_CERTIFICATE_AMOUNT,
  EMPTY_CERTIFICATE_FORM,
  GREETING_MAX,
  NAME_MAX,
  amountAfterKey,
  brandsWithProducts,
  certificateErrors,
  type CertificateAmount,
  type CertificateError,
  type CertificateErrors,
  type CertificateForm,
} from "./certificate";
import styles from "./CertificatePage.module.css";

/**
 * /certificate: «Сертифікат FULLA», a demo showcase (like FULLA+). The cherry certificate on the
 * left shows the chosen amount at once; on the right the amounts, the benefits, the form and
 * «Купити». «Купити» only checks the form and opens the demo confirmation: no payment, and
 * nothing about the recipient is ever sent to the server.
 */
export function CertificatePage() {
  useDocumentTitle(t.pageTitle);
  const brands = useQuery({ queryKey: brandsQueryKey, queryFn: getBrands });
  const [amount, setAmount] = useState<CertificateAmount>(
    DEFAULT_CERTIFICATE_AMOUNT,
  );
  const [form, setForm] = useState<CertificateForm>(EMPTY_CERTIFICATE_FORM);
  const [errors, setErrors] = useState<CertificateErrors>({});
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <CertificatePageView
        brandCount={brands.data ? brandsWithProducts(brands.data) : null}
        amount={amount}
        form={form}
        errors={errors}
        onAmount={setAmount}
        onChange={(field, value) => {
          setForm((old) => ({ ...old, [field]: value }));
          // A fixed field loses its error at once; others wait for «Купити».
          setErrors((old) => {
            if (old[field] === undefined) return old;
            const next = { ...old };
            delete next[field];
            return next;
          });
        }}
        onBuy={(event) => {
          const result = buyCertificate(form);
          setErrors(result.errors);
          if (result.ok) setConfirming(true);
          else focusFirstInvalid(event.currentTarget);
        }}
      />
      <CertificateConfirmDialog
        open={confirming}
        amount={amount}
        form={form}
        onClose={() => setConfirming(false)}
      />
    </>
  );
}

/**
 * «Купити сертифікат»: only the form's check. A demo — no request of any kind (no payment, no
 * recipient data on the server); ok = the confirmation may open.
 */
export function buyCertificate(form: CertificateForm): {
  ok: boolean;
  errors: CertificateErrors;
} {
  const errors = certificateErrors(form);
  return { ok: Object.keys(errors).length === 0, errors };
}

function focusFirstInvalid(formElement: HTMLFormElement) {
  formElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
}

export function errorText(code: CertificateError): string {
  switch (code) {
    case "EMAIL_REQUIRED":
      return t.emailRequired;
    case "EMAIL_FORMAT":
      return t.emailFormat;
    case "GREETING_TOO_LONG":
      return t.greetingTooLong(GREETING_MAX);
  }
}

/** The cherry certificate: «FULLA», the amount, «на будь-яку річ…» and the hedgehog. */
export function CertificateCard({
  amount,
  small = false,
}: {
  amount: number;
  /** The miniature of the confirmation. */
  small?: boolean;
}) {
  return (
    <div
      className={`${styles.card} ${small ? styles.cardSmall : ""}`}
      role="img"
      aria-label={t.cardLabel(amount)}
      data-certificate-card=""
    >
      <div className={styles.cardTop} aria-hidden="true">
        <span className={styles.cardBrand}>{t.cardBrand}</span>
        <span className={styles.cardKind}>{t.cardKind}</span>
      </div>
      <div className={styles.cardBottom} aria-hidden="true">
        {/* key: a new amount fades in again (no animation with reduced motion, the CSS). */}
        <span key={amount} className={styles.cardSum} data-card-sum="">
          {t.amount(amount)}
        </span>
        <span className={styles.cardFor}>{t.cardFor}</span>
      </div>
      <img
        className={styles.hedgehog}
        src={hedgehogIcon}
        alt=""
        aria-hidden="true"
        draggable={false}
      />
    </div>
  );
}

export interface CertificatePageViewProps {
  /** The brands with published cards; null while loading or after a failed request. */
  brandCount: number | null;
  amount: CertificateAmount;
  form: CertificateForm;
  errors: CertificateErrors;
  onAmount: (amount: CertificateAmount) => void;
  onChange: (field: keyof CertificateForm, value: string) => void;
  onBuy: (event: FormEvent<HTMLFormElement>) => void;
}

/** The page's markup (the tests render it in node). */
export function CertificatePageView({
  brandCount,
  amount,
  form,
  errors,
  onAmount,
  onChange,
  onBuy,
}: CertificatePageViewProps) {
  const id = useId();
  const field = (name: keyof CertificateForm) => `${id}-${name}`;
  const errorId = (name: keyof CertificateForm) => `${id}-${name}-error`;
  const greetingLength = [...form.greeting].length;

  const onAmountKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const next = amountAfterKey(amount, event.key);
    if (next === null) return;
    event.preventDefault();
    onAmount(next);
    event.currentTarget.parentElement
      ?.querySelector<HTMLElement>(`[data-amount="${next}"]`)
      ?.focus();
  };

  const errorLine = (name: keyof CertificateForm) => {
    const code = errors[name];
    return code === undefined ? null : (
      <p id={errorId(name)} role="alert" className={styles.error}>
        {errorText(code)}
      </p>
    );
  };
  const invalid = (name: keyof CertificateForm) =>
    errors[name] === undefined
      ? {}
      : { "aria-invalid": true, "aria-describedby": errorId(name) };

  return (
    <section className={styles.page} aria-labelledby={`${id}-title`}>
      <div className={styles.cardColumn}>
        <CertificateCard amount={amount} />
      </div>

      <div className={styles.details}>
        <header className={styles.top}>
          <h1 id={`${id}-title`} className={styles.heading}>
            {t.heading}
          </h1>
          <p className={styles.subtitle} data-subtitle="">
            {brandCount !== null && brandCount > 0
              ? t.subtitle(brandCount)
              : t.subtitleNoCount}
          </p>
        </header>

        <div className={styles.amountsBlock}>
          <p id={`${id}-amounts`} className={styles.caption}>
            {t.amountsLabel}
          </p>
          <div
            role="radiogroup"
            aria-labelledby={`${id}-amounts`}
            className={styles.amounts}
          >
            {CERTIFICATE_AMOUNTS_UAH.map((value) => {
              const chosen = value === amount;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={chosen}
                  tabIndex={chosen ? 0 : -1}
                  data-amount={value}
                  className={`${styles.pill} ${chosen ? styles.pillChosen : ""}`}
                  onClick={() => onAmount(value)}
                  onKeyDown={onAmountKey}
                >
                  {t.amount(value)}
                </button>
              );
            })}
          </div>
        </div>

        <ul className={styles.benefits} aria-label={t.benefitsLabel}>
          {t.benefits.map((benefit) => (
            <li key={benefit} className={styles.benefit}>
              <CheckIcon className={styles.check} />
              <span>{benefit}</span>
            </li>
          ))}
        </ul>

        <form
          className={styles.form}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            onBuy(event);
          }}
        >
          <div className={styles.field}>
            <label htmlFor={field("to")}>
              {t.to} <span className={styles.optional}>({t.optional})</span>
            </label>
            <input
              id={field("to")}
              name="to"
              autoComplete="off"
              maxLength={NAME_MAX}
              placeholder={t.toPlaceholder}
              value={form.to}
              onChange={(event) => onChange("to", event.target.value)}
            />
          </div>
          <div className={styles.field}>
            <label htmlFor={field("email")}>{t.email}</label>
            <input
              id={field("email")}
              name="email"
              type="email"
              inputMode="email"
              autoComplete="off"
              required
              aria-required="true"
              value={form.email}
              onChange={(event) => onChange("email", event.target.value)}
              {...invalid("email")}
            />
            {errorLine("email")}
          </div>
          <div className={styles.field}>
            <label htmlFor={field("from")}>
              {t.from} <span className={styles.optional}>({t.optional})</span>
            </label>
            <input
              id={field("from")}
              name="from"
              autoComplete="name"
              maxLength={NAME_MAX}
              placeholder={t.fromPlaceholder}
              value={form.from}
              onChange={(event) => onChange("from", event.target.value)}
            />
          </div>
          <div className={styles.field}>
            <div className={styles.labelRow}>
              <label htmlFor={field("greeting")}>
                {t.greeting}{" "}
                <span className={styles.optional}>({t.optional})</span>
              </label>
              <span
                className={`${styles.counter} ${greetingLength > GREETING_MAX ? styles.counterOver : ""}`}
                aria-live="polite"
                data-greeting-count=""
              >
                {t.greetingCount(greetingLength, GREETING_MAX)}
              </span>
            </div>
            <textarea
              id={field("greeting")}
              name="greeting"
              rows={4}
              maxLength={GREETING_MAX}
              placeholder={t.greetingPlaceholder}
              value={form.greeting}
              onChange={(event) => onChange("greeting", event.target.value)}
              {...invalid("greeting")}
            />
            {errorLine("greeting")}
          </div>

          <button type="submit" className={styles.buy} data-buy="">
            {t.buy(amount)}
          </button>
          <p className={styles.demo}>{t.demoSmall}</p>
        </form>
      </div>
    </section>
  );
}

/**
 * The demo confirmation: the miniature certificate, «Кому», the greeting, «Це демо…» and
 * «Зрозуміло». The native <dialog> (focus inside, Esc, the dimmed page), as ConfirmDialog.
 */
export function CertificateConfirmDialog({
  open,
  amount,
  form,
  onClose,
}: {
  open: boolean;
  amount: number;
  form: CertificateForm;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || dialog === null) return;
    const active = document.activeElement;
    return openModal(
      dialog,
      active instanceof HTMLElement ? active : null,
      okRef.current,
    );
  }, [open]);
  return (
    <CertificateConfirmView
      open={open}
      amount={amount}
      form={form}
      onClose={onClose}
      dialogRef={dialogRef}
      okRef={okRef}
    />
  );
}

export function CertificateConfirmView({
  open,
  amount,
  form,
  onClose,
  dialogRef,
  okRef,
}: {
  open: boolean;
  amount: number;
  form: CertificateForm;
  onClose: () => void;
  dialogRef?: Ref<HTMLDialogElement>;
  okRef?: Ref<HTMLButtonElement>;
}) {
  const titleId = useId();
  const to = form.to.trim();
  const greeting = form.greeting.trim();
  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(event) => handleCancelEvent(event, onClose)}
      onClick={(event) => {
        if (isBackdropClick(event)) onClose();
      }}
    >
      {open && (
        <div className={styles.dialogContent} data-certificate-confirm="">
          <h2 id={titleId} className={styles.dialogTitle}>
            {t.confirmTitle}
          </h2>
          <CertificateCard amount={amount} small />
          <dl className={styles.summary}>
            <div>
              <dt>{t.confirmTo}</dt>
              <dd>
                {to === "" ? form.email.trim() : `${to} · ${form.email.trim()}`}
              </dd>
            </div>
            {greeting !== "" && (
              <div>
                <dt>{t.confirmGreeting}</dt>
                <dd className={styles.greetingText}>{greeting}</dd>
              </div>
            )}
          </dl>
          <p className={styles.dialogDemo}>{t.confirmDemo}</p>
          <button
            ref={okRef}
            type="button"
            className={styles.buy}
            onClick={onClose}
          >
            {t.confirmOk}
          </button>
        </div>
      )}
    </dialog>
  );
}
