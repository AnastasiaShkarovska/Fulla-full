import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { getFeedPage } from "../../api/client";
import { usePlatformDiscounts } from "../../shared/appConfig";
import type { FeedCard, SubscriptionStatus } from "../../api/types";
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
import { CheckIcon } from "../../shared/icons";
import { loginPathWithNext } from "../../shared/loginNext";
import {
  FAVORITES_LIMIT_ACCOUNT,
  FAVORITES_LIMIT_PLUS,
} from "../../shared/favoritesLimit";

/**
 * The price of FULLA+ per month, in UAH: «99 ₴» on /plus. Змінити тут (the one place of the
 * price; no payment yet, every subscription is a demo).
 */
export const PLUS_PRICE_UAH = 99;

/** The way back to /plus after the login of a guest. */
export const PLUS_LOGIN_PATH = loginPathWithNext("/plus");

/** The categories whose photo shows best what a try-on is (worn on the body). */
const EXAMPLE_CATEGORIES = new Set(["dresses", "tops", "outerwear", "suits"]);

/**
 * The example of /plus: a product of the catalogue with a photo (no made-up «before/after», no
 * photos of people from elsewhere). A dress, a top or a coat first, else the first card.
 */
export function exampleCard(items: readonly FeedCard[]): FeedCard | null {
  const withPhoto = items.filter((item) => item.photoUrl.trim() !== "");
  return (
    withPhoto.find(
      (item) =>
        item.category !== undefined && EXAMPLE_CATEGORIES.has(item.category),
    ) ??
    withPhoto[0] ??
    null
  );
}

/**
 * /plus (ADR-0030) as a plan card: the try-on example, the card «FULLA+ · 99 ₴ на місяць» with
 * what really works, «Підписатися» (a guest: «Увійти й підписатися» → /login?next=/plus), and
 * the questions. No payment yet: the card says so, and «Підписатися» starts the demo
 * subscription at once. With FULLA+: «Підписка активна» and «Керувати» → «Керування
 * підпискою» below (cancel, the try-on photo).
 */
export function PlusPage() {
  const plus = usePlus();
  const subscribe = useSubscribe();
  const cancel = useCancelSubscription();
  const [confirming, setConfirming] = useState(false);
  const platformDiscounts = usePlatformDiscounts();
  useDocumentTitle(t.pageTitle);
  // One short page of the feed is enough for the example photo.
  const example = useQuery({
    queryKey: ["plus-example"],
    queryFn: () => getFeedPage(null, 24),
    staleTime: 10 * 60 * 1000,
  });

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
        example={example.data ? exampleCard(example.data.items) : null}
        onSubscribe={() => subscribe.mutate()}
        onCancel={() => setConfirming(true)}
        // With FULLA+ the photo is added right here (the same block as on /account).
        photo={<PlusAccountBlock photoOnly />}
      />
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
  /** The catalogue product of the try-on example; null = the cream card with its caption only. */
  example?: FeedCard | null;
  /** «Підписатися» of a logged-in buyer (a guest gets the login link instead). */
  onSubscribe: () => void;
  onCancel: () => void;
  /** «Фото для примірки» in «Керування підпискою» (active only). */
  photo?: ReactNode;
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
  example = null,
  onSubscribe,
  onCancel,
  photo,
}: PlusPageViewProps) {
  const active = status?.active === true;
  const [photoFailed, setPhotoFailed] = useState(false);
  const showPhoto = example !== null && !photoFailed;
  return (
    <section className={styles.page} aria-labelledby="plus-title">
      <header className={styles.top}>
        <h1 id="plus-title" className={styles.heading}>
          {t.heading}
        </h1>
        <p className={styles.subtitle}>{t.subtitle}</p>
      </header>

      <div className={styles.offer}>
        {/* First in the markup: on a phone the price and the button are seen at once. */}
        <section
          className={styles.plan}
          aria-labelledby="plus-plan"
          data-plan=""
        >
          <h2 id="plus-plan" className={styles.planName}>
            {t.name}
          </h2>
          <p className={styles.priceLine}>
            <span className={styles.price} data-price="">
              {t.price(PLUS_PRICE_UAH)}
            </span>{" "}
            <span className={styles.perMonth}>{t.perMonth}</span>
          </p>
          <ul className={styles.features} aria-label={t.benefitsLabel}>
            {t
              .planFeatures(FAVORITES_LIMIT_PLUS, FAVORITES_LIMIT_ACCOUNT)
              .map((feature) => (
                <li key={feature} className={styles.feature}>
                  <CheckIcon className={styles.check} />
                  <span>{feature}</span>
                </li>
              ))}
            {/* «Знижки й акції»: FULLA+ takes 5% off every order (the server counts it), only
                while FULLA's own discounts are on (ADR-0033). */}
            {platformDiscounts && (
              <li className={styles.feature} data-plus-discount="">
                <CheckIcon className={styles.check} />
                <span>{discountTexts.plusDiscount}</span>
              </li>
            )}
          </ul>

          {loading ? (
            <p role="status" className={styles.loading}>
              {t.loading}
            </p>
          ) : active ? (
            <div className={styles.activeRow}>
              <p className={styles.activeBadge} role="status">
                <CheckIcon className={styles.activeIcon} />
                {t.activeBadge}
              </p>
              <a className={styles.manageLink} href="#plus-manage">
                {t.manage}
              </a>
            </div>
          ) : isLoggedIn ? (
            <button
              type="button"
              className={styles.primary}
              onClick={onSubscribe}
              disabled={busy}
            >
              {subscribing ? t.subscribing : t.subscribeNow}
            </button>
          ) : (
            <Link className={styles.primary} to={PLUS_LOGIN_PATH}>
              {t.loginAndSubscribe}
            </Link>
          )}
          <p className={styles.demo}>{t.demoSmall}</p>
          {error !== null && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
        </section>

        <figure className={styles.example} aria-label={t.exampleLabel}>
          <div className={styles.examplePhoto}>
            {showPhoto ? (
              <img
                className={styles.exampleImage}
                src={example.photoUrl}
                alt={t.exampleAlt(example.name)}
                decoding="async"
                referrerPolicy="no-referrer"
                draggable={false}
                onError={() => setPhotoFailed(true)}
              />
            ) : (
              <span className={styles.exampleMark} aria-hidden="true">
                FULLA+
              </span>
            )}
          </div>
          <figcaption className={styles.exampleCaption}>
            {t.exampleCaption}
          </figcaption>
        </figure>
      </div>

      {active && (
        <section
          id="plus-manage"
          className={styles.manage}
          aria-labelledby="plus-manage-title"
        >
          <h2 id="plus-manage-title" className={styles.sectionTitle}>
            {t.manageTitle}
          </h2>
          <div className={styles.manageCard}>
            <p className={styles.since}>
              {status.startedAt !== null
                ? t.activeSince(shortDate(status.startedAt))
                : t.active}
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
          {photo}
        </section>
      )}

      <section className={styles.faq} aria-labelledby="plus-faq">
        <h2 id="plus-faq" className={styles.sectionTitle}>
          {t.faqTitle}
        </h2>
        {t.faq(FAVORITES_LIMIT_ACCOUNT).map((item) => (
          <details key={item.question} className={styles.question}>
            <summary className={styles.summary}>{item.question}</summary>
            <p className={styles.answer}>{item.answer}</p>
          </details>
        ))}
      </section>
    </section>
  );
}
