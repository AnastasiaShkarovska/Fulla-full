import { QueryClientContext, useQuery } from "@tanstack/react-query";
import { useContext } from "react";
import { NavLink } from "react-router";
import type { BrandStats } from "../../api/types";
import { formatOrderDate } from "../../shared/cart/OrderDetailsView";
import { useDocumentTitle } from "../../shared/documentTitle";
import { useBlockingQuery } from "../../shared/HedgehogScreen/blockingLoad";
import { APP_LOCALE } from "../../shared/locale";
import { brandStatsTexts as t } from "../../shared/messages";
import { formatPrice } from "../../shared/price";
import { brandStatsKey, getBrandStats } from "./api";
import css from "./BrandPaymentsPage.module.css";
import { monthLabel, rateText, totals } from "./paymentSettings";

/** «Статистика» in the cabinet menu (ADR-0033): always, clicks and likes exist without checkout. */
export function BrandStatsNavLink() {
  if (useContext(QueryClientContext) === undefined) return null;
  return <NavLink to="/brand/stats">{t.navLabel}</NavLink>;
}

/**
 * /brand/stats (ADR-0033): per month — brand orders, paid, delivered, the paid sum, visits and
 * likes from FULLA — and the commission placeholder (nothing is charged while it is off).
 */
export function BrandStatsPage() {
  useDocumentTitle(`${t.title} — FULLA`);
  const stats = useQuery({ queryKey: brandStatsKey, queryFn: getBrandStats });
  useBlockingQuery(stats);
  if (stats.data === undefined) return <p role="status">{t.loading}</p>;
  return <BrandStatsView stats={stats.data} />;
}

/** The page without hooks (the tests render it in node). */
export function BrandStatsView({ stats }: { stats: BrandStats }) {
  const sum = totals(stats.months);
  return (
    <section className={css.page} aria-labelledby="stats-title">
      <header className={css.head}>
        <h1 id="stats-title" className={css.title}>
          {t.title}
        </h1>
        <p className={css.lead}>{t.lead}</p>
      </header>

      <dl className={css.tiles}>
        <Tile label={t.orders} value={String(sum.orders)} />
        <Tile label={t.paid} value={String(sum.paid)} />
        <Tile label={t.delivered} value={String(sum.delivered)} />
        <Tile label={t.paidSum} value={formatPrice(sum.paidUah)} />
        <Tile label={t.clicks} value={String(sum.clicks)} />
        <Tile label={t.likes} value={String(sum.likes)} />
      </dl>

      {stats.months.length === 0 ? (
        <p className={css.hint}>{t.empty}</p>
      ) : (
        <div className={css.tableWrap}>
          <table className={css.table}>
            <thead>
              <tr>
                <th scope="col">{t.month}</th>
                <th scope="col">{t.orders}</th>
                <th scope="col">{t.paid}</th>
                <th scope="col">{t.delivered}</th>
                <th scope="col">{t.paidSum}</th>
                <th scope="col">{t.clicks}</th>
                <th scope="col">{t.likes}</th>
              </tr>
            </thead>
            <tbody>
              {stats.months.map((m) => (
                <tr key={m.month}>
                  <th scope="row">{monthLabel(m.month, APP_LOCALE)}</th>
                  <td>{m.orders}</td>
                  <td>{m.paid}</td>
                  <td>{m.delivered}</td>
                  <td>{formatPrice(m.paidUah)}</td>
                  <td>{m.clicks}</td>
                  <td>{m.likes}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>{t.total}</td>
                <td>{sum.orders}</td>
                <td>{sum.paid}</td>
                <td>{sum.delivered}</td>
                <td>{formatPrice(sum.paidUah)}</td>
                <td>{sum.clicks}</td>
                <td>{sum.likes}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <p className={css.hint}>{t.note}</p>

      <section className={css.card} aria-labelledby="commission-title">
        <h2 id="commission-title" className={css.subtitle}>
          {t.commissionTitle}
        </h2>
        {!stats.commission.enabled && <p>{t.commissionFree}</p>}
        {stats.commission.freeUntil && (
          <p>
            {t.commissionFreeUntil(formatOrderDate(stats.commission.freeUntil))}
          </p>
        )}
        {Number(stats.commission.ratePercent) > 0 && (
          <p className={css.hint}>
            {t.commissionRate(rateText(stats.commission))}
          </p>
        )}
        <p className={css.hint}>
          {t.commissionCharged}: {formatPrice(stats.commission.chargedUah)}
        </p>
        <p className={css.hint}>{t.commissionNotice}</p>
      </section>
    </section>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className={css.tile}>
      <dt className={css.tileLabel}>{label}</dt>
      <dd className={css.tileValue}>{value}</dd>
    </div>
  );
}
