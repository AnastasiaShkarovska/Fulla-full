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
  orderStatusTexts,
  paymentTexts as t,
} from "../../shared/messages";
import { NotFoundPage } from "../../shared/NotFoundPage";
import { formatPrice } from "../../shared/price";
import {
  completeFakePayment,
  getCheckoutOrder,
  goToPayment,
  retryPayment,
} from "./api";
import { nextPart, returnStep, stepOf } from "./paySteps";
import { handoffRedirect } from "./qrPay";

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
  const part = params.get("part") ?? "";
  const label = params.get("label");
  const amount = Number(params.get("amount") ?? "0");

  const finish = async (success: boolean) => {
    setBusy(true);
    try {
      await completeFakePayment(payment, success);
      // The same way back as from a real provider: /checkout/return decides what comes next.
      await navigate(
        `/checkout/return?order=${encodeURIComponent(order)}&part=${encodeURIComponent(part)}`,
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
        {label !== null && <p className={styles.subtitle}>{label}</p>}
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
 * /checkout/pay/go?to=&data=&signature= : what the QR code of «QR-кодом через застосунок банку»
 * opens on the phone. LiqPay Checkout is opened by a form POST only, so this page posts the same
 * form there at once — to LiqPay only (handoffRedirect), never to another site. «Перейти до
 * оплати» does the same by hand.
 */
export function PaymentHandoffPage() {
  useDocumentTitle(`${t.handoffTitle} — FULLA`);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const redirect = handoffRedirect(params);
  const go = () => {
    if (redirect !== null) goToPayment(redirect, (path) => void navigate(path));
  };

  useEffect(() => {
    if (redirect !== null) goToPayment(redirect, (path) => void navigate(path));
    // Once, on opening: the form is posted a single time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <CheckoutOnly>
      <section className={`${styles.page} ${styles.narrow}`}>
        {redirect === null ? (
          <p className={styles.problem} role="alert">
            {t.handoffInvalid}
          </p>
        ) : (
          <>
            <h1 className={styles.title}>{t.handoffTitle}</h1>
            <div className={styles.actions}>
              <button type="button" className={styles.primary} onClick={go}>
                {t.handoffButton}
              </button>
            </div>
          </>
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
  const [params] = useSearchParams();
  const part = params.get("part");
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
    const order_ = encodeURIComponent(number);
    const step = returnStep(order.data, part, tries >= RETURN_POLL_TRIES);
    if (step.kind === "success") {
      void navigate(`/checkout/success?order=${order_}`, { replace: true });
    } else if (step.kind === "failed") {
      void navigate(`/checkout/failed?order=${order_}`, { replace: true });
    } else if (step.kind === "next") {
      const note =
        step.paid !== null
          ? `&paid=${encodeURIComponent(step.paid)}`
          : step.failed !== null
            ? `&failed=${encodeURIComponent(step.failed)}`
            : "";
      void navigate(`/checkout/pay?order=${order_}${note}`, { replace: true });
    } else {
      const timer = setTimeout(() => setTries((n) => n + 1), RETURN_POLL_MS);
      return () => clearTimeout(timer);
    }
  }, [order.data, tries, number, part, navigate]);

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
                : order.data.paymentStatus === "COD"
                  ? t.successCod
                  : t.successPartlyPaid}{" "}
              {t.emailSent(order.data.contact.email)}
            </p>
          )}
        </header>
        {order.data !== undefined && (
          <div className={success.details}>
            <OrderDetailsView order={order.data} canPay />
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

/**
 * /checkout/pay?order=[&part=][&paid=][&failed=] (ADR-0033): an order of several brands is paid
 * brand by brand, each into the brand's own LiqPay. «Оплата 1 з 2: <бренд>», the parts and their
 * status, «Оплатити» and «Оплатити пізніше». Between two payments it says how the last one went.
 */
export function PayStepsPage() {
  const number = useOrderNumber();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { isLoggedIn } = useBuyerSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const order = useQuery({
    queryKey: ["checkout-order", number, "pay"],
    queryFn: () => getCheckoutOrder(number),
    enabled: number !== "",
    retry: false,
  });
  const next =
    order.data === undefined ? null : nextPart(order.data, params.get("part"));
  const step =
    order.data !== undefined && next !== null ? stepOf(order.data, next) : null;
  useDocumentTitle(
    `${next !== null && step !== null ? t.stepTitle(step.index, step.count, next.brandName) : t.checking} — FULLA`,
  );

  useEffect(() => {
    if (order.data !== undefined && next === null) {
      void navigate(`/checkout/success?order=${encodeURIComponent(number)}`, {
        replace: true,
      });
    }
  }, [order.data, next, number, navigate]);

  const paidPart = order.data?.brandOrders.find(
    (bo) => bo.id === params.get("paid"),
  );
  const failedPart = order.data?.brandOrders.find(
    (bo) => bo.id === params.get("failed"),
  );

  const pay = async () => {
    if (next === null) return;
    setBusy(true);
    setError(null);
    try {
      goToPayment(
        await retryPayment(number, next.id),
        (path) => void navigate(path),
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
      <section
        className={`${styles.page} ${styles.narrow}`}
        aria-labelledby="pay-title"
      >
        {order.isError && <p>{t.notFound}</p>}
        {order.data !== undefined && next !== null && step !== null && (
          <>
            {paidPart !== undefined && (
              <p className={success.paidNote} role="status">
                ✓ {t.stepPaid(paidPart.brandName)}
              </p>
            )}
            {failedPart !== undefined && (
              <p className={styles.problem} role="alert">
                {t.stepFailed(failedPart.brandName)}
              </p>
            )}
            <h1 id="pay-title" className={styles.title}>
              {t.stepTitle(step.index, step.count, next.brandName)}
            </h1>
            <p className={styles.muted}>{t.stepsLead}</p>
            <ol className={success.parts} aria-label={t.partsTitle}>
              {order.data.brandOrders.map((bo) => (
                <li
                  key={bo.id}
                  className={success.part}
                  data-current={bo.id === next.id}
                  data-paid={bo.paymentStatus === "PAID"}
                >
                  <span className={success.partBrand}>{bo.brandName}</span>
                  <span>{formatPrice(bo.amountUah ?? bo.subtotalUah)}</span>
                  <span className={success.partStatus}>
                    {bo.paymentStatus === undefined
                      ? ""
                      : orderStatusTexts.payment[bo.paymentStatus]}
                  </span>
                </li>
              ))}
            </ol>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.primary}
                disabled={busy}
                onClick={() => void pay()}
              >
                {t.payNow(formatPrice(next.amountUah ?? next.subtotalUah))}
              </button>
              <Link
                to={
                  isLoggedIn
                    ? `/account/orders/${encodeURIComponent(number)}`
                    : `/checkout/success?order=${encodeURIComponent(number)}`
                }
                className={styles.secondary}
              >
                {t.payLater}
              </Link>
            </div>
            <p className={styles.muted}>{t.payLaterNote}</p>
            {error !== null && (
              <p className={styles.problem} role="alert">
                {error}
              </p>
            )}
          </>
        )}
        {order.isPending && number !== "" && <p role="status">{t.checking}</p>}
      </section>
    </CheckoutOnly>
  );
}
