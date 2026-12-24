import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link, Navigate, useSearchParams } from "react-router";
import type {
  EligibleReturnOrder,
  ReturnStatus,
  ReturnSummary,
} from "../../api/types";
import { accountPath } from "../../shared/accountTabs";
import { useAppConfig } from "../../shared/appConfig";
import { useBuyerSession } from "../../shared/buyerSession";
import { formatOrderDate } from "../../shared/cart/OrderDetailsView";
import { errorMessage } from "../../shared/errors";
import { useDocumentTitle } from "../../shared/documentTitle";
import { ReturnIcon } from "../../shared/icons";
import { loginPathWithNext } from "../../shared/loginNext";
import { returnsTexts as t } from "../../shared/messages";
import { formatPrice } from "../../shared/price";
import {
  eligibleReturnsKey,
  getEligibleReturnOrders,
  getMyReturns,
  returnsKey,
} from "./api";
import { ReturnForm } from "./ReturnForm";
import styles from "./Returns.module.css";

/** Where «Повернути або обміняти» of «Мої замовлення» leads: the form of that brand order. */
export function returnFormPath(brandOrderId: string): string {
  return `/returns?${new URLSearchParams({ order: brandOrderId }).toString()}`;
}

/** Where «Оформити повернення або обмін» leads: the choice of the order. */
export const RETURNS_PICK_PATH = "/returns?step=pick";

/**
 * /returns «Повернення і обмін» (ADR-0034), open to everyone. A guest reads the rules and logs
 * in; a buyer starts a request (?step=pick → the orders that fit the 14 days, ?order=<id> → the
 * form) and sees «Мої заявки» below the orders. Without a step a buyer's page is the tab
 * «Повернення» of /account (ReturnsPanel). Without checkout on the platform: the rules only.
 */
export function ReturnsPage() {
  useDocumentTitle(`${t.title} — FULLA`);
  const config = useAppConfig();
  const session = useBuyerSession();
  const [params] = useSearchParams();
  const enabled = config.data?.checkoutEnabled === true;
  const loggedIn = session.isLoggedIn;
  const active = enabled && loggedIn;
  const step = params.get("step");
  const order = params.get("order");

  const requests = useQuery({
    queryKey: returnsKey,
    queryFn: getMyReturns,
    enabled: active,
  });
  const eligible = useQuery({
    queryKey: eligibleReturnsKey,
    queryFn: getEligibleReturnOrders,
    enabled: active && step === "pick",
  });

  if (config.isPending || session.isPending)
    return <p role="status">{t.loading}</p>;
  if (active && order === null && step !== "pick")
    return <Navigate to={accountPath("returns")} replace />;

  return (
    <section
      className={`${styles.page} ${styles.pageWide}`}
      aria-labelledby="returns-title"
    >
      <h1 id="returns-title" className={styles.title}>
        {t.title}
      </h1>
      {!active ? (
        <ReturnsGuestView loggedIn={loggedIn} enabled={enabled} />
      ) : (
        <ReturnsLayout>
          {order !== null ? (
            <ReturnForm brandOrderId={order} />
          ) : (
            <>
              <OrderPicker
                orders={eligible.data}
                pending={eligible.isPending}
                failed={eligible.isError}
              />
              <MyRequests
                requests={requests.data}
                pending={requests.isPending}
              />
            </>
          )}
        </ReturnsLayout>
      )}
    </section>
  );
}

/** «Повернення» of the cabinet (/account?tab=returns): start a request, «Мої заявки», the rules. */
export function ReturnsPanel() {
  const config = useAppConfig();
  const enabled = config.data?.checkoutEnabled === true;
  const requests = useQuery({
    queryKey: returnsKey,
    queryFn: getMyReturns,
    enabled,
  });
  if (config.isPending) return <p role="status">{t.loading}</p>;
  if (!enabled) return <ReturnsGuestView loggedIn enabled={false} />;
  return (
    <ReturnsLayout>
      <Link to={RETURNS_PICK_PATH} className={styles.primary}>
        <ReturnIcon className={styles.icon} />
        {t.start}
      </Link>
      <MyRequests requests={requests.data} pending={requests.isPending} />
      {requests.isError && <p role="alert">{errorMessage(requests.error)}</p>}
    </ReturnsLayout>
  );
}

/**
 * The buyer's returns: under 1024px one column — the order (or the form), «Мої заявки», and
 * the rules folded at the bottom (<details>); from 1024px two columns over the content's width —
 * the same left column (~60%) and «Правила» open on the right (~40%), sticky while scrolling.
 * The two rule blocks are the same text; CSS shows one of them (the other is display: none, so
 * screen readers hear it once).
 */
export function ReturnsLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.columns}>
      <div className={styles.mainColumn}>
        {children}
        <details className={`${styles.card} ${styles.rulesFolded}`}>
          <summary className={styles.strong}>{t.rulesTitle}</summary>
          <Rules />
        </details>
      </div>
      <aside
        className={`${styles.card} ${styles.rulesAside}`}
        aria-labelledby="returns-rules-title"
      >
        <h2 id="returns-rules-title" className={styles.subtitle}>
          {t.rulesTitle}
        </h2>
        <Rules />
      </aside>
    </div>
  );
}

/** A guest (or the platform's checkout off): the rules and «Увійти, щоб оформити». */
export function ReturnsGuestView({
  loggedIn,
  enabled,
}: {
  loggedIn: boolean;
  enabled: boolean;
}) {
  // From 1024px: the intro and «Увійти» on the left, the rules on the right (always open).
  return (
    <div className={styles.columns}>
      <div className={styles.mainColumn}>
        <p className={styles.text}>{t.intro}</p>
        {!loggedIn && enabled && (
          <Link to={loginPathWithNext("/returns")} className={styles.primary}>
            {t.guestLogin}
          </Link>
        )}
      </div>
      <div className={`${styles.card} ${styles.sticky}`}>
        <h2 className={styles.subtitle}>{t.rulesTitle}</h2>
        <Rules />
      </div>
    </div>
  );
}

function Rules() {
  return (
    <ul className={styles.rules}>
      {t.rules.map((rule) => (
        <li key={rule}>{rule}</li>
      ))}
    </ul>
  );
}

/** «Оберіть замовлення»: brand orders delivered ≤ 14 days ago with an item left. */
export function OrderPicker({
  orders,
  pending,
  failed = false,
}: {
  orders: EligibleReturnOrder[] | undefined;
  pending: boolean;
  failed?: boolean;
}) {
  return (
    <div className={styles.card}>
      <h2 className={styles.subtitle}>{t.pickTitle}</h2>
      {pending && !failed && <p role="status">{t.loading}</p>}
      {orders?.length === 0 && <p className={styles.muted}>{t.pickEmpty}</p>}
      {orders !== undefined && orders.length > 0 && (
        <ul className={styles.list}>
          {orders.map((order) => (
            <li key={order.brandOrderId}>
              <Link
                to={returnFormPath(order.brandOrderId)}
                className={styles.orderButton}
              >
                <span className={styles.row}>
                  <span className={styles.strong}>
                    {t.pickOrder(order.orderNumber)}
                  </span>
                  <span>{order.brandName}</span>
                </span>
                <span className={styles.muted}>
                  {t.returnable(order.returnableQuantity)} ·{" "}
                  {t.until(formatOrderDate(order.deadline))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link to={accountPath("returns")} className={styles.link}>
        {t.cancelPick}
      </Link>
    </div>
  );
}

/** The colour of a status badge: green while it moves, red when refused, grey when over. */
export function statusTone(status: ReturnStatus): "go" | "stop" | "quiet" {
  if (status === "REJECTED" || status === "REFUND_FAILED") return "stop";
  if (status === "CANCELLED" || status === "CLOSED") return "quiet";
  return "go";
}

export function StatusBadge({ status }: { status: ReturnStatus }) {
  return (
    <span className={styles.badge} data-tone={statusTone(status)}>
      {t.statuses[status]}
    </span>
  );
}

/** «Мої заявки», newest first. */
export function MyRequests({
  requests,
  pending,
}: {
  requests: ReturnSummary[] | undefined;
  pending: boolean;
}) {
  return (
    <section className={styles.form} aria-labelledby="my-returns-title">
      <h2 id="my-returns-title" className={styles.subtitle}>
        {t.myRequests}
      </h2>
      {pending && <p role="status">{t.loading}</p>}
      {requests?.length === 0 && (
        <p className={`${styles.card} ${styles.emptyCard}`}>{t.noRequests}</p>
      )}
      {requests !== undefined && requests.length > 0 && (
        <ul className={styles.list}>
          {requests.map((request) => (
            <li key={request.id}>
              <Link
                to={`/returns/${encodeURIComponent(request.id)}`}
                className={styles.orderButton}
              >
                <span className={styles.row}>
                  <span className={styles.strong}>
                    {t.typeNames[request.type]} ·{" "}
                    {t.pickOrder(request.orderNumber)}
                  </span>
                  <StatusBadge status={request.status} />
                </span>
                <span className={styles.muted}>
                  {request.brandName} · {t.itemsCount(request.itemsCount)} ·{" "}
                  {t.from(formatOrderDate(request.createdAt))}
                  {request.type === "RETURN" &&
                    ` · ${formatPrice(request.refundAmountUah)}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
