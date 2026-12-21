import { useEffect, useId, useRef, useState, type Ref } from "react";
import { useNavigate } from "react-router";
import type { PaymentRedirect } from "../../api/types";
import { ApiError } from "../../api/client";
import { useAppConfig } from "../../shared/appConfig";
import { checkoutTexts as t, errorText } from "../../shared/messages";
import { handleCancelEvent, openModal } from "../../shared/modalControl";
import { formatPrice } from "../../shared/price";
import styles from "../../shared/cart/codeDialogs.module.css";
import { getCheckoutOrder, goToPayment, retryPayment } from "./api";
import { QrCode } from "./QrCode";
import {
  formatTimer,
  isLocalBase,
  otherMethodPath,
  publicBase,
  qrPayPath,
  pollPayment,
  qrTarget,
  QR_TIMEOUT_MS,
} from "./qrPay";

export interface QrPayDialogViewProps {
  orderNumber: string;
  amountUah: number;
  /** What the QR code opens (qrTarget); null while a new one is being made. */
  target: string | null;
  /** The public address is localhost: a phone cannot open it. */
  local: boolean;
  remainingMs: number;
  /** Set when asking for a new QR code failed. */
  error: string | null;
  renewing: boolean;
  onRenew: () => void;
  onOpenHere: () => void;
  /** «Інший спосіб оплати» and Esc: back to the choice, the order stays. */
  onOtherMethod: () => void;
  titleId: string;
  dialogRef?: Ref<HTMLDialogElement>;
  firstRef?: Ref<HTMLButtonElement>;
}

/**
 * The QR payment window, without hooks (the tests read it in node): «Скануй камерою телефону
 * або застосунком банку», the big QR code, the amount in cherry, «Чекаємо на оплату…» with the
 * olive dots and 10:00; then «Час вийшов» and «Показати новий QR».
 */
export function QrPayDialogView({
  orderNumber,
  amountUah,
  target,
  local,
  remainingMs,
  error,
  renewing,
  onRenew,
  onOpenHere,
  onOtherMethod,
  titleId,
  dialogRef,
  firstRef,
}: QrPayDialogViewProps) {
  const expired = remainingMs <= 0;
  const amount = formatPrice(amountUah);
  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      data-qr-pay=""
      onCancel={(event) => handleCancelEvent(event, onOtherMethod)}
    >
      <div className={styles.content}>
        <h2 id={titleId} className={styles.title}>
          {t.qrTitle}
        </h2>
        <p className={styles.muted}>{t.qrOrder(orderNumber)}</p>
        {target === null ? (
          <p className={styles.muted} role="status">
            {t.qrPreparing}
          </p>
        ) : (
          <QrCode
            text={target}
            label={t.qrLabel(amount)}
            className={expired ? `${styles.qr} ${styles.qrExpired}` : styles.qr}
          />
        )}
        {local && <p className={styles.muted}>{t.qrLocalHint}</p>}
        <p className={styles.amount} data-qr-amount="">
          {amount}
        </p>
        {expired ? (
          <>
            <p className={styles.problem} role="alert">
              {t.qrExpired}
            </p>
            <div className={styles.actions}>
              <button
                ref={firstRef}
                type="button"
                className={styles.button}
                disabled={renewing}
                onClick={onRenew}
              >
                {t.qrNew}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className={styles.waiting} role="status">
              <span className={styles.dots} aria-hidden="true">
                <span className={styles.dot} />
                <span className={styles.dot} />
                <span className={styles.dot} />
              </span>
              {t.qrWaiting}
            </p>
            <p className={styles.muted}>
              {t.qrTimeLeft}{" "}
              <span className={styles.timer} data-qr-timer="">
                {formatTimer(remainingMs)}
              </span>
            </p>
            <div className={styles.actions}>
              <button
                ref={firstRef}
                type="button"
                className={styles.secondary}
                disabled={target === null}
                onClick={onOpenHere}
              >
                {t.qrOpenHere}
              </button>
            </div>
          </>
        )}
        {error !== null && (
          <p className={styles.problem} role="alert">
            {error}
          </p>
        )}
        <button type="button" className={styles.link} onClick={onOtherMethod}>
          {t.qrOtherMethod}
        </button>
      </div>
    </dialog>
  );
}

/**
 * «QR-кодом через застосунок банку» after «Оплатити»: the order is placed as a card payment;
 * its payment page goes into a QR code under FULLA_PUBLIC_BASE_URL. Every ~3 s the order is
 * asked again: paid → «Дякуємо», failed → «Оплата не пройшла». After 10 minutes the code is
 * greyed out and «Показати новий QR» starts the payment again (a new payment page). «Інший
 * спосіб оплати» (or Esc) goes to the order's payment page, so the order is never lost.
 */
export function QrPayDialog({
  orderNumber,
  amountUah,
  redirect: firstRedirect,
}: {
  orderNumber: string;
  amountUah: number;
  redirect: PaymentRedirect;
}) {
  const navigate = useNavigate();
  const config = useAppConfig();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const firstRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const [redirect, setRedirect] = useState<PaymentRedirect | null>(
    firstRedirect,
  );
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [renewing, setRenewing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remainingMs = startedAt + QR_TIMEOUT_MS - now;

  const base = publicBase(config.data?.publicBaseUrl, window.location.origin);
  const target = redirect === null ? null : qrTarget(redirect, base);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    return openModal(dialog, null, firstRef.current);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Every ~3 s while this QR code is valid; paid → «Дякуємо», failed → «Оплата не пройшла».
  useEffect(() => {
    const polling = pollPayment({
      fetchOrder: () => getCheckoutOrder(orderNumber),
      deadline: startedAt + QR_TIMEOUT_MS,
      onDecided: (state) => {
        const path = qrPayPath(state, orderNumber);
        if (path !== null) void navigate(path, { replace: true });
      },
    });
    return polling.stop;
  }, [orderNumber, startedAt, navigate]);

  const renew = async () => {
    setRenewing(true);
    setError(null);
    setRedirect(null);
    try {
      setRedirect(await retryPayment(orderNumber));
      setStartedAt(Date.now());
      setNow(Date.now());
    } catch (e) {
      setRedirect(firstRedirect);
      setError(
        errorText(e instanceof ApiError ? e.code : "SERVICE_UNAVAILABLE"),
      );
    } finally {
      setRenewing(false);
    }
  };

  return (
    <QrPayDialogView
      orderNumber={orderNumber}
      amountUah={amountUah}
      target={target}
      local={isLocalBase(base)}
      remainingMs={remainingMs}
      error={error}
      renewing={renewing}
      onRenew={() => void renew()}
      onOpenHere={() => {
        if (redirect !== null)
          goToPayment(redirect, (path) => void navigate(path));
      }}
      onOtherMethod={() =>
        void navigate(otherMethodPath(orderNumber), { replace: true })
      }
      titleId={titleId}
      dialogRef={dialogRef}
      firstRef={firstRef}
    />
  );
}
