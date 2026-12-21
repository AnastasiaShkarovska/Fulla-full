import {
  QueryClientContext,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { OrderItemMeasurements } from "../../shared/tailoring/OrderItemMeasurements";
import { useContext, useState } from "react";
import { NavLink } from "react-router";
import { ApiError } from "../../api/client";
import type { BrandOrderDetails } from "../../api/types";
import { useAppConfig, useCheckoutEnabled } from "../../shared/appConfig";
import { formatOrderDate } from "../../shared/cart/OrderDetailsView";
import { sizeName } from "../../shared/cart/cartView";
import styles from "../../shared/cart/shop.module.css";
import css from "./BrandOrdersPage.module.css";
import { useDocumentTitle } from "../../shared/documentTitle";
import {
  brandOrdersTexts as t,
  errorText,
  orderStatusTexts,
} from "../../shared/messages";
import { NotFoundPage } from "../../shared/NotFoundPage";
import { formatPrice } from "../../shared/price";
import {
  actOnBrandOrder,
  brandOrdersKey,
  getBrandOrder,
  getBrandOrders,
  getSalesReport,
  isValidTtn,
  normalizeTtn,
  type BrandOrderAction,
} from "./api";
import { useBlockingQuery } from "../../shared/HedgehogScreen/blockingLoad";

/** «Замовлення (N нових)» in the cabinet menu; nothing while checkout is off (ADR-0029). */
export function BrandOrdersNavLink() {
  if (useContext(QueryClientContext) === undefined) return null;
  return <BrandOrdersNavLinkInner />;
}

function BrandOrdersNavLinkInner() {
  const enabled = useCheckoutEnabled();
  const orders = useQuery({
    queryKey: brandOrdersKey,
    queryFn: getBrandOrders,
    enabled,
  });
  if (!enabled) return null;
  return (
    <NavLink to="/brand/orders">
      {t.navLabel(orders.data?.newCount ?? 0)}
    </NavLink>
  );
}

function todayKyiv(): string {
  // en-CA formats as YYYY-MM-DD.
  return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Kyiv" });
}

function monthStart(day: string): string {
  return `${day.slice(0, 8)}01`;
}

/**
 * /brand/orders: the brand's orders, new ones first (ADR-0029, stage 6). The brand confirms,
 * cancels with a reason, ships with a Nova Poshta TTN and marks delivered; plus a sales report.
 */
export function BrandOrdersPage() {
  useDocumentTitle(`${t.title} — FULLA`);
  const config = useAppConfig();
  const enabled = config.data?.checkoutEnabled === true;
  const orders = useQuery({
    queryKey: brandOrdersKey,
    queryFn: getBrandOrders,
    enabled,
  });
  useBlockingQuery(orders);
  const [openId, setOpenId] = useState<string | null>(null);

  if (config.isPending) return <p role="status">{t.loading}</p>;
  if (!enabled) return <NotFoundPage />;
  return (
    <div className={`${styles.page} ${styles.wide}`}>
      <h1 className={styles.title}>
        {t.title}
        {orders.data !== undefined && orders.data.newCount > 0 && (
          <span className={`${styles.badge} ${styles.badgeNew}`}>
            {t.newCount(orders.data.newCount)}
          </span>
        )}
      </h1>
      {orders.isPending && <p role="status">{t.loading}</p>}
      {orders.data?.orders.length === 0 && (
        <div className={css.emptyCard}>
          <span className={css.emptyIcon} aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="28"
              height="28"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M6 7h12l-1 13H7L6 7Z" />
              <path d="M9 7a3 3 0 0 1 6 0" />
            </svg>
          </span>
          <div className={css.emptyBody}>
            <p className={css.emptyTitle}>{t.emptyTitle}</p>
            <p className={styles.muted}>{t.emptyText}</p>
          </div>
        </div>
      )}
      <ul className={styles.list}>
        {orders.data?.orders.map((o) => (
          <li key={o.id} className={styles.panel}>
            <button
              type="button"
              className={styles.panelHead}
              aria-expanded={openId === o.id}
              onClick={() => setOpenId(openId === o.id ? null : o.id)}
            >
              <span className={styles.subtitle}>
                {t.order(o.orderNumber)} · {formatOrderDate(o.createdAt)}
              </span>
              <span
                className={`${styles.badge} ${o.status === "NEW" ? styles.badgeNew : ""} ${o.status === "CANCELLED" ? styles.badgeBad : ""}`}
              >
                {orderStatusTexts.brand[o.status]}
              </span>
            </button>
            <p className={styles.row}>
              <span>
                {o.buyerName} · {orderStatusTexts.payment[o.paymentStatus]}
              </span>
              <strong>{formatPrice(o.subtotalUah)}</strong>
            </p>
            {openId === o.id && <BrandOrderPanel id={o.id} />}
          </li>
        ))}
      </ul>
      <SalesReportPanel />
    </div>
  );
}

function BrandOrderPanel({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const order = useQuery({
    queryKey: [...brandOrdersKey, id],
    queryFn: () => getBrandOrder(id),
  });
  const act = useMutation({
    mutationFn: (action: BrandOrderAction) => actOnBrandOrder(id, action),
    onSuccess: (updated) => {
      queryClient.setQueryData([...brandOrdersKey, id], updated);
      void queryClient.invalidateQueries({
        queryKey: brandOrdersKey,
        exact: true,
      });
    },
  });
  if (order.data === undefined) return <p role="status">{t.loading}</p>;
  return (
    <BrandOrderBody
      order={order.data}
      busy={act.isPending}
      error={act.error instanceof ApiError ? errorText(act.error.code) : null}
      onAction={(a) => act.mutate(a)}
    />
  );
}

export function BrandOrderBody({
  order,
  busy,
  error,
  onAction,
}: {
  order: BrandOrderDetails;
  busy: boolean;
  error: string | null;
  onAction: (action: BrandOrderAction) => void;
}) {
  const [reason, setReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [ttn, setTtn] = useState("");
  const canCancel = order.status === "NEW" || order.status === "CONFIRMED";
  const d = order.delivery;
  return (
    <div className={styles.list}>
      <div className={styles.fields}>
        <p>
          <strong>{t.buyer}: </strong>
          {order.contact.firstName} {order.contact.lastName}
        </p>
        <p>
          <strong>{t.contacts}: </strong>
          {order.contact.phone}, {order.contact.email}
        </p>
        <p>
          <strong>{t.delivery}: </strong>
          {orderStatusTexts.delivery[d.method]}, {d.cityName},{" "}
          {d.warehouseName ?? d.address}
        </p>
      </div>
      <h3 className={styles.subtitle}>{t.items}</h3>
      <ul className={styles.list}>
        {order.items.map((item) => (
          <li key={`${item.productId}-${item.size}-${item.color ?? ""}`}>
            {item.name} — {sizeName(item.size)}
            {item.color ? `, ${item.color}` : ""}
            {item.sku ? ` (${t.sku(item.sku)})` : ""} × {item.quantity} ={" "}
            {formatPrice(item.priceUah * item.quantity)}
            {/* «Під мірки»: every measurement, the comment, the sewing days. */}
            <OrderItemMeasurements item={item} full />
          </li>
        ))}
      </ul>
      {order.cancelReason !== undefined && (
        <p className={styles.problem}>
          {t.cancelReason}: {order.cancelReason}
        </p>
      )}
      {order.ttn !== undefined && (
        <p>
          {t.ttn}: {order.ttn}{" "}
          {order.trackingUrl !== undefined && (
            <a
              className={styles.link}
              href={order.trackingUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              ↗
            </a>
          )}
        </p>
      )}
      <div className={styles.actions}>
        {order.status === "NEW" && (
          <button
            type="button"
            className={styles.primary}
            disabled={busy}
            onClick={() => onAction({ kind: "confirm" })}
          >
            {t.confirm}
          </button>
        )}
        {order.status === "CONFIRMED" && (
          <form
            className={styles.actions}
            onSubmit={(e) => {
              e.preventDefault();
              onAction({ kind: "ship", ttn: normalizeTtn(ttn) });
            }}
          >
            <label className={styles.field}>
              <span className={styles.label}>{t.ttn}</span>
              <input
                className={styles.input}
                inputMode="numeric"
                autoComplete="off"
                value={ttn}
                onChange={(e) => setTtn(e.target.value)}
                placeholder="20450000000000"
              />
            </label>
            <button
              type="submit"
              className={styles.primary}
              disabled={busy || !isValidTtn(normalizeTtn(ttn))}
            >
              {t.ship}
            </button>
          </form>
        )}
        {order.status === "SHIPPED" && (
          <button
            type="button"
            className={styles.secondary}
            disabled={busy}
            onClick={() => onAction({ kind: "deliver" })}
          >
            {t.deliver}
          </button>
        )}
        {canCancel && !cancelling && (
          <button
            type="button"
            className={styles.textButton}
            disabled={busy}
            onClick={() => setCancelling(true)}
          >
            {t.cancel}
          </button>
        )}
      </div>
      {canCancel && cancelling && (
        <form
          className={styles.fields}
          onSubmit={(e) => {
            e.preventDefault();
            onAction({ kind: "cancel", reason: reason.trim() });
          }}
        >
          <label className={styles.field}>
            <span className={styles.label}>{t.cancelReason}</span>
            <textarea
              className={styles.input}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <div className={styles.actions}>
            <button
              type="submit"
              className={styles.primary}
              disabled={busy || reason.trim() === ""}
            >
              {t.cancelConfirm}
            </button>
            <button
              type="button"
              className={styles.textButton}
              onClick={() => setCancelling(false)}
            >
              {t.close}
            </button>
          </div>
        </form>
      )}
      {error !== null && (
        <p className={styles.problem} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function SalesReportPanel() {
  const today = todayKyiv();
  const [from, setFrom] = useState(monthStart(today));
  const [to, setTo] = useState(today);
  const [asked, setAsked] = useState<{ from: string; to: string }>({
    from: monthStart(today),
    to: today,
  });
  const report = useQuery({
    queryKey: [...brandOrdersKey, "report", asked.from, asked.to],
    queryFn: () => getSalesReport(asked.from, asked.to),
  });
  return (
    <section className={styles.panel} aria-labelledby="report-title">
      <h2 id="report-title" className={styles.subtitle}>
        {t.reportTitle}
      </h2>
      <p className={styles.muted}>{t.reportNote}</p>
      <form
        className={css.reportForm}
        onSubmit={(e) => {
          e.preventDefault();
          setAsked({ from, to });
        }}
      >
        <label className={styles.field}>
          <span className={styles.label}>{t.from}</span>
          <input
            className={styles.input}
            type="date"
            value={from}
            max={to}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{t.to}</span>
          <input
            className={styles.input}
            type="date"
            value={to}
            min={from}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        <button
          type="submit"
          className={`${styles.secondary} ${css.reportButton}`}
        >
          {t.showReport}
        </button>
      </form>
      {report.data !== undefined && (
        <dl className={css.stats}>
          <div className={css.stat}>
            <dt>{t.statOrders}</dt>
            <dd>{report.data.ordersCount}</dd>
          </div>
          <div className={css.stat}>
            <dt>{t.statItems}</dt>
            <dd>{report.data.itemsCount}</dd>
          </div>
          <div className={css.stat}>
            <dt>{t.statSales}</dt>
            <dd>{formatPrice(report.data.salesUah)}</dd>
          </div>
          <div className={css.stat}>
            <dt>{t.statDelivered}</dt>
            <dd>{formatPrice(report.data.deliveredUah)}</dd>
          </div>
        </dl>
      )}
      {report.error instanceof ApiError && (
        <p className={styles.problem} role="alert">
          {errorText(report.error.code)}
        </p>
      )}
    </section>
  );
}
