import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ApiError } from "../../api/client";
import { useAppConfig } from "../../shared/appConfig";
import { useBuyerSession } from "../../shared/buyerSession";
import { OrderDetailsView } from "../../shared/cart/OrderDetailsView";
import styles from "../../shared/cart/shop.module.css";
import success from "./OrderSuccess.module.css";
import { useDocumentTitle } from "../../shared/documentTitle";
import {
  cartTexts,
  errorText,
  paymentTexts as t,
} from "../../shared/messages.uk";
import { NotFoundPage } from "../../shared/NotFoundPage";
import { formatPrice } from "../../shared/price";
import {
  completeFakePayment,
  getCheckoutOrder,
  goToPayment,
  retryPayment,
} from "./api";

/** How long /checkout/return waits for the provider's callback before showing the order. */
const RETURN_POLL_MS = 2000;
const RETURN_POLL_TRIES = 15;

function useOrderNumber(): string {
  const [params] = useSearchParams();
  return params.get("order") ?? "";
}

function CheckoutOnly({ children }: { children: React.ReactNode }) {
  const config = useAppConfig();
  if (config.isPending) return <p role="status">{cartTexts.loading}</p>;
  if (config.data?.checkoutEnabled !== true) return <NotFoundPage />;
  return <>{children}</>;
}

/**
 * /checkout/pay/fake (ADR-0029): the FakePaymentProvider's page for development and tests.
 * Its buttons report the result to the backend through the same signed-callback path.
 */
export function FakePayPage() {
  useDocumentTitle(`${t.fakeTitle} — FULLA`);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const payment = params.get("payment") ?? "";
  const order = params.get("order") ?? "";
  const amount = Number(params.get("amount") ?? "0");

  const finish = async (success: boolean) => {
    setBusy(true);
    try {
      await completeFakePayment(payment, success);
      await navigate(
        `/checkout/${success ? "success" : "failed"}?order=${encodeURIComponent(order)}`,
      );
    } catch (e) {
      setBusy(false);
      setError(
        errorText(e instanceof ApiError ? e.code : "SERVICE_UNAVAILABLE"),
      );
    }
  };

  return (
    <CheckoutOnly>
      <section className={`${styles.page} ${styles.narrow}`}>
        <h1 className={styles.title}>{t.fakeTitle}</h1>
        <p className={styles.draft}>{t.fakeNote}</p>
        <p>{t.fakeAmount(formatPrice(amount), order)}</p>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.primary}
            disabled={busy}
            onClick={() => void finish(true)}
          >
            {t.fakeSuccess}
          </button>
          <button
            type="button"
            className={styles.secondary}
            disabled={busy}
            onClick={() => void finish(false)}
          >
            {t.fakeFail}
          </button>
        </div>
        {error !== null && (
          <p className={styles.problem} role="alert">
            {error}
          </p>
        )}
      </section>
    </CheckoutOnly>
  );
}

/**
 * /checkout/return?order= : where the payment provider sends the buyer back. The provider's
 * callback may come a little later, so the order is asked again for up to ~30 s.
 */
export function PaymentReturnPage() {
  useDocumentTitle(`${t.checking} — FULLA`);
  const number = useOrderNumber();
  const navigate = useNavigate();
  const [tries, setTries] = useState(0);
  const order = useQuery({
    queryKey: ["checkout-order", number, tries],
    queryFn: () => getCheckoutOrder(number),
    enabled: number !== "",
    retry: false,
  });

  useEffect(() => {
    if (order.data === undefined) return;
    const status = order.data.paymentStatus;
    if (status === "PAID" || status === "COD") {
      void navigate(`/checkout/success?order=${encodeURIComponent(number)}`, {
        replace: true,
      });
    } else if (status === "FAILED" || tries >= RETURN_POLL_TRIES) {
      void navigate(`/checkout/failed?order=${encodeURIComponent(number)}`, {
        replace: true,
      });
    } else {
      const timer = setTimeout(() => setTries((n) => n + 1), RETURN_POLL_MS);
      return () => clearTimeout(timer);
    }
  }, [order.data, tries, number, navigate]);

  return (
    <CheckoutOnly>
      <section className={`${styles.page} ${styles.narrow}`}>
        <p role="status">{order.isError ? t.notFound : t.checking}</p>
      </section>
    </CheckoutOnly>
  );
}

/** /checkout/success?order= : «Дякуємо!» with the order as placed. */
export function OrderSuccessPage() {
  useDocumentTitle(`${t.successTitle} — FULLA`);
  const number = useOrderNumber();
  const { isLoggedIn } = useBuyerSession();
  const order = useQuery({
    queryKey: ["checkout-order", number],
    queryFn: () => getCheckoutOrder(number),
    enabled: number !== "",
    retry: false,
  });
  return (
    <CheckoutOnly>
      <section
        className={`${styles.page} ${success.page}`}
        aria-labelledby="success-title"
      >
        <header className={success.head}>
          <span className={success.check} aria-hidden="true">
            <svg viewBox="0 0 24 24" width="30" height="30" fill="none">
              <path
                d="M5 12.5l4.5 4.5L19 7.5"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <h1 id="success-title" className={`${styles.title} ${success.title}`}>
            {t.successTitle}
          </h1>
          <p className={`${styles.subtitle} ${success.number}`}>
            {t.successNumber(number)}
          </p>
          {order.data !== undefined && (
            <p className={success.lead}>
              {order.data.paymentStatus === "PAID"
                ? t.successPaid
                : t.successCod}{" "}
              {t.emailSent(order.data.contact.email)}
            </p>
          )}
        </header>
        {order.data !== undefined && (
          <div className={success.details}>
            <OrderDetailsView order={order.data} />
          </div>
        )}
        {order.isError && <p className={success.lead}>{t.notFound}</p>}
        <div className={`${styles.actions} ${success.actions}`}>
          {isLoggedIn && (
            <Link to="/account/orders" className={styles.secondary}>
              {t.myOrders}
            </Link>
          )}
          <Link to="/feed" className={styles.primary}>
            {t.continueShopping}
          </Link>
        </div>
      </section>
    </CheckoutOnly>
  );
}

/** /checkout/failed?order= : the card payment did not go through; «Спробувати ще раз». */
export function OrderFailedPage() {
  useDocumentTitle(`${t.failedTitle} — FULLA`);
  const number = useOrderNumber();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const retry = async () => {
    setBusy(true);
    setError(null);
    try {
      goToPayment(await retryPayment(number), (path) => void navigate(path));
    } catch (e) {
      setBusy(false);
      setError(
        errorText(e instanceof ApiError ? e.code : "SERVICE_UNAVAILABLE"),
      );
    }
  };

  return (
    <CheckoutOnly>
      <section className={`${styles.page} ${styles.narrow}`}>
        <h1 className={styles.title}>{t.failedTitle}</h1>
        <p>{t.failedText}</p>
        <p className={styles.muted}>{t.successNumber(number)}</p>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.primary}
            disabled={busy || number === ""}
            onClick={() => void retry()}
          >
            {t.retry}
          </button>
          <Link to="/cart" className={styles.secondary}>
            {cartTexts.goToCart}
          </Link>
        </div>
        {error !== null && (
          <p className={styles.problem} role="alert">
            {error}
          </p>
        )}
      </section>
    </CheckoutOnly>
  );
}
