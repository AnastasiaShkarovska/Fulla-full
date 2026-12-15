import { useState } from "react";
import { useNavigate } from "react-router";
import { usePlatformDiscounts } from "../../shared/appConfig";
import type { SubscriptionStatus } from "../../api/types";
import { ConfirmDialog } from "../../shared/ConfirmDialog";
import { useDocumentTitle } from "../../shared/documentTitle";
import { discountTexts, plusTexts as t } from "../../shared/messages";
import {
  useCancelSubscription,
  usePlus,
  useSubscribe,
} from "../../shared/plus/plusApi";
import { PlusAccountBlock } from "../account/PlusAccountBlock";
import styles from "./PlusPage.module.css";
import { APP_LOCALE } from "../../shared/locale";

/**
 * /plus (ADR-0030): what FULLA+ gives, «Підписатись» and «Скасувати підписку». No payment yet:
 * the page says so, and «Підписатись» starts the demo subscription at once. A guest pressing
 * it goes to /login.
 */
export function PlusPage() {
  const plus = usePlus();
  const navigate = useNavigate();
  const subscribe = useSubscribe();
  const cancel = useCancelSubscription();
  const [confirming, setConfirming] = useState(false);
  const platformDiscounts = usePlatformDiscounts();
  useDocumentTitle(t.pageTitle);

  const failed = subscribe.isError || cancel.isError;
  return (
    <>
      <PlusPageView
        platformDiscounts={platformDiscounts}
        loading={plus.isPending}
        isLoggedIn={plus.isLoggedIn}
        status={plus.status}
        busy={subscribe.isPending || cancel.isPending}
        subscribing={subscribe.isPending}
        canceling={cancel.isPending}
        error={failed ? t.failed : null}
        onSubscribe={() => {
          if (!plus.isLoggedIn) void navigate("/login");
          else subscribe.mutate();
        }}
        onCancel={() => setConfirming(true)}
      />
      {/* With FULLA+ the photo is added right here (the same block as on /account). */}
      {plus.status?.active === true && (
        <div className={styles.photoHere}>
          <PlusAccountBlock photoOnly />
        </div>
      )}
      <ConfirmDialog
        open={confirming}
        title={t.cancelConfirmTitle}
        confirmLabel={t.cancelConfirm}
        cancelLabel={t.cancelKeep}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          cancel.mutate();
        }}
      />
    </>
  );
}

export interface PlusPageViewProps {
  /** ADR-0033: show «−5% на всі замовлення» (FULLA's own discount); off by default. */
  platformDiscounts?: boolean;
  loading: boolean;
  isLoggedIn: boolean;
  status: SubscriptionStatus | null;
  busy: boolean;
  subscribing: boolean;
  canceling: boolean;
  error: string | null;
  onSubscribe: () => void;
  onCancel: () => void;
}

/** «12.12.2026» from an ISO time. */
export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(APP_LOCALE, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/** Hook-free markup of /plus (the tests render it in node). */
export function PlusPageView({
  platformDiscounts = false,
  loading,
  isLoggedIn,
  status,
  busy,
  subscribing,
  canceling,
  error,
  onSubscribe,
  onCancel,
}: PlusPageViewProps) {
  const active = status?.active === true;
  return (
    <section className={styles.page} aria-labelledby="plus-title">
      <div className={styles.card}>
        <h1 id="plus-title" className={styles.heading}>
          {t.heading}
        </h1>
        <p className={styles.lead}>{t.lead}</p>
        <ul className={styles.benefits} aria-label={t.benefitsLabel}>
          {t.benefits.map((benefit, index) => (
            <li
              key={benefit.title}
              className={styles.benefit}
              data-main={index === 0 ? "" : undefined}
            >
              <strong className={styles.benefitTitle}>{benefit.title}</strong>
              <span className={styles.benefitText}>{benefit.text}</span>
            </li>
          ))}
          {/* «Знижки й акції»: FULLA+ takes 5% off every order (the server counts it), only while
              FULLA's own discounts are on (ADR-0033). */}
          {platformDiscounts && (
            <li className={styles.benefit} data-plus-discount="">
              <strong className={styles.benefitTitle}>
                {discountTexts.plusDiscount}
              </strong>
            </li>
          )}
        </ul>
        <p className={styles.demo} role="note">
          {t.demoNote}
        </p>

        {loading ? (
          <p role="status">{t.loading}</p>
        ) : active ? (
          <div className={styles.actions}>
            <p className={styles.active} role="status">
              {t.active}
              {status.startedAt !== null && (
                <span className={styles.since}>
                  {t.activeSince(shortDate(status.startedAt))}
                </span>
              )}
            </p>
            <button
              type="button"
              className={styles.secondary}
              onClick={onCancel}
              disabled={busy}
            >
              {canceling ? t.canceling : t.cancel}
            </button>
          </div>
        ) : (
          <div className={styles.actions}>
            {!isLoggedIn && <p className={styles.hint}>{t.loginFirst}</p>}
            <button
              type="button"
              className={styles.primary}
              onClick={onSubscribe}
              disabled={busy}
            >
              {subscribing ? t.subscribing : t.subscribe}
            </button>
          </div>
        )}
        {error !== null && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
