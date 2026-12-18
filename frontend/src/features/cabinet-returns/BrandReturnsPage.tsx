import {
  QueryClientContext,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useContext, useId, useState, type ReactNode } from "react";
import { NavLink } from "react-router";
import type { ReturnDetails, ReturnSummary } from "../../api/types";
import { useAppConfig, useCheckoutEnabled } from "../../shared/appConfig";
import { formatOrderDate } from "../../shared/cart/OrderDetailsView";
import styles from "../../shared/cart/shop.module.css";
import { useDocumentTitle } from "../../shared/documentTitle";
import { errorMessage } from "../../shared/errors";
import { brandReturnsTexts as t, returnsTexts } from "../../shared/messages";
import { NotFoundPage } from "../../shared/NotFoundPage";
import { formatPrice } from "../../shared/price";
import { isValidTtn, normalizeTtn } from "../orders/api";
import {
  actOnBrandReturn,
  brandReturnsKey,
  getBrandReturn,
  getBrandReturns,
  type BrandReturnAction,
} from "./api";
import { brandButtons, lineLabel, newRequestsCount } from "./logic";
import css from "./BrandReturns.module.css";

/** «Повернення (N нових)» in the cabinet's bar: only while checkout is on (ADR-0034). */
export function BrandReturnsNavLink() {
  if (useContext(QueryClientContext) === undefined) return null;
  return <BrandReturnsNavLinkInner />;
}

function BrandReturnsNavLinkInner() {
  const enabled = useCheckoutEnabled();
  const requests = useQuery({
    queryKey: brandReturnsKey,
    queryFn: () => getBrandReturns(),
    enabled,
  });
  if (!enabled) return null;
  return (
    <NavLink to="/brand/returns">
      {t.navLabel(newRequestsCount(requests.data ?? []))}
    </NavLink>
  );
}

/** /brand/returns: the brand's return and exchange requests, newest first. */
export function BrandReturnsPage() {
  useDocumentTitle(`${t.title} — FULLA`);
  const config = useAppConfig();
  const enabled = config.data?.checkoutEnabled === true;
  const requests = useQuery({
    queryKey: brandReturnsKey,
    queryFn: () => getBrandReturns(),
    enabled,
  });
  if (config.isPending) return <p role="status">{t.loading}</p>;
  if (!enabled) return <NotFoundPage />;
  const count = newRequestsCount(requests.data ?? []);
  return (
    <div className={`${styles.page} ${styles.wide}`}>
      <h1 className={styles.title}>
        {t.title}
        {count > 0 && (
          <span className={`${styles.badge} ${styles.badgeNew}`}>
            {t.newCount(count)}
          </span>
        )}
      </h1>
      {requests.isPending && <p role="status">{t.loading}</p>}
      {requests.data?.length === 0 && (
        <div className={css.empty}>
          <p className={css.emptyTitle}>{t.emptyTitle}</p>
          <p className={styles.muted}>{t.emptyText}</p>
        </div>
      )}
      <ul className={styles.list}>
        {requests.data?.map((request) => (
          <BrandReturnCard key={request.id} request={request} />
        ))}
      </ul>
    </div>
  );
}

function BrandReturnCard({ request }: { request: ReturnSummary }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const act = useMutation({
    mutationFn: (action: BrandReturnAction) =>
      actOnBrandReturn(request.id, action),
    onSuccess: (updated) => {
      queryClient.setQueryData([...brandReturnsKey, request.id], updated);
      void queryClient.invalidateQueries({
        queryKey: brandReturnsKey,
        exact: true,
      });
    },
  });
  return (
    <BrandReturnCardView
      request={request}
      busy={act.isPending}
      error={act.isError ? errorMessage(act.error) : null}
      onAction={(action) => act.mutate(action)}
      open={open}
      onToggle={() => setOpen((o) => !o)}
      details={open ? <BrandReturnDetails id={request.id} /> : null}
    />
  );
}

/** The chip of a status in the cabinet's colours (new = badgeNew, refused or failed = badgeBad). */
function statusClass(status: ReturnSummary["status"]): string {
  if (status === "REQUESTED" || status === "DISPUTE")
    return `${styles.badge} ${styles.badgeNew}`;
  if (status === "REJECTED" || status === "REFUND_FAILED")
    return `${styles.badge} ${styles.badgeBad}`;
  return styles.badge ?? "";
}

/** One card of the list with its buttons (the tests render it in node). */
export function BrandReturnCardView({
  request,
  busy,
  error,
  onAction,
  open = false,
  onToggle,
  details = null,
}: {
  request: ReturnSummary;
  busy: boolean;
  error: string | null;
  onAction: (action: BrandReturnAction) => void;
  open?: boolean;
  onToggle?: () => void;
  details?: ReactNode;
}) {
  const id = useId();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [ttn, setTtn] = useState("");
  const [ttnTried, setTtnTried] = useState(false);
  const buttons = brandButtons(request);
  const sum = formatPrice(request.refundAmountUah);
  const cleanTtn = normalizeTtn(ttn);

  return (
    <li className={styles.panel}>
      <div className={styles.row}>
        <span className={styles.subtitle}>
          {t.card(request.orderNumber)} · {returnsTexts.typeNames[request.type]}
        </span>
        <span className={statusClass(request.status)}>
          {returnsTexts.statuses[request.status]}
        </span>
      </div>
      <ul className={css.lines}>
        {request.items.map((line, index) => (
          <li key={index}>{lineLabel(line)}</li>
        ))}
      </ul>
      <p className={styles.muted}>
        {t.reason(returnsTexts.reasons[request.reason])} ·{" "}
        {formatOrderDate(request.createdAt)}
        {request.type === "RETURN" && ` · ${sum}`}
      </p>
      {request.status === "REFUND_FAILED" && (
        <p className={css.warning}>{t.refundFailed}</p>
      )}

      {buttons.length > 0 && !rejecting && (
        <div className={styles.actions}>
          {buttons.includes("approve") && (
            <button
              type="button"
              className={styles.primary}
              disabled={busy}
              onClick={() => onAction({ kind: "approve" })}
            >
              {t.approve}
            </button>
          )}
          {buttons.includes("reject") && (
            <button
              type="button"
              className={styles.secondary}
              disabled={busy}
              onClick={() => setRejecting(true)}
            >
              {t.reject}
            </button>
          )}
          {buttons.includes("receiveRefund") && (
            <button
              type="button"
              className={styles.primary}
              disabled={busy}
              onClick={() => onAction({ kind: "receive" })}
            >
              {t.receiveRefund(sum)}
            </button>
          )}
          {buttons.includes("receive") && (
            <button
              type="button"
              className={styles.primary}
              disabled={busy}
              onClick={() => onAction({ kind: "receive" })}
            >
              {t.receive}
            </button>
          )}
          {buttons.includes("markRefunded") && (
            <button
              type="button"
              className={styles.primary}
              disabled={busy}
              onClick={() => onAction({ kind: "mark-refunded" })}
            >
              {t.markRefunded(sum)}
            </button>
          )}
          {buttons.includes("retry") && (
            <button
              type="button"
              className={styles.primary}
              disabled={busy}
              onClick={() => onAction({ kind: "retry-refund" })}
            >
              {t.retry}
            </button>
          )}
        </div>
      )}

      {buttons.includes("shipExchange") && (
        <form
          className={styles.actions}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setTtnTried(true);
            if (isValidTtn(cleanTtn))
              onAction({ kind: "ship-exchange", ttn: cleanTtn });
          }}
        >
          <label className={styles.field}>
            <span className={styles.label}>{t.exchangeTtn}</span>
            <input
              className={styles.input}
              inputMode="numeric"
              autoComplete="off"
              value={ttn}
              aria-invalid={ttnTried && !isValidTtn(cleanTtn)}
              aria-describedby={`${id}-ttn`}
              onChange={(e) => setTtn(e.target.value)}
            />
            <span
              id={`${id}-ttn`}
              className={
                ttnTried && !isValidTtn(cleanTtn)
                  ? styles.fieldError
                  : styles.muted
              }
            >
              {returnsTexts.ttnHint}
            </span>
          </label>
          <button type="submit" className={styles.primary} disabled={busy}>
            {t.shipExchange}
          </button>
        </form>
      )}

      {rejecting && (
        <form
          className={styles.fields}
          onSubmit={(event) => {
            event.preventDefault();
            if (reason.trim() === "") return;
            onAction({ kind: "reject", reason: reason.trim() });
            setRejecting(false);
          }}
        >
          <label className={styles.field}>
            <span className={styles.label}>{t.rejectReason}</span>
            <textarea
              className={styles.input}
              required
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
              {t.rejectConfirm}
            </button>
            <button
              type="button"
              className={styles.secondary}
              onClick={() => setRejecting(false)}
            >
              {t.rejectCancel}
            </button>
          </div>
        </form>
      )}

      {error !== null && (
        <p role="alert" className={styles.fieldError}>
          {error}
        </p>
      )}
      {onToggle !== undefined && (
        <button
          type="button"
          className={styles.textButton}
          aria-expanded={open}
          onClick={onToggle}
        >
          {open ? t.less : t.more}
        </button>
      )}
      {details}
    </li>
  );
}

function BrandReturnDetails({ id }: { id: string }) {
  const details = useQuery({
    queryKey: [...brandReturnsKey, id],
    queryFn: () => getBrandReturn(id),
  });
  if (details.data === undefined) return <p role="status">{t.loading}</p>;
  return <BrandReturnDetailsView details={details.data} />;
}

/** «Деталі»: the comment, the photos, the TTN, LiqPay's answers and the history. */
export function BrandReturnDetailsView({
  details,
}: {
  details: ReturnDetails;
}) {
  return (
    <div className={styles.fields}>
      <p>{t.payer(returnsTexts.payer[details.shippingPayer])}</p>
      {details.comment != null && <p>{t.comment(details.comment)}</p>}
      {details.photos.length > 0 && (
        <div>
          <p className={styles.muted}>{t.photos}</p>
          <div className={css.gallery}>
            {details.photos.map((url, index) => (
              <a key={url} href={url} target="_blank" rel="noopener noreferrer">
                <img src={url} alt={t.photoAlt(index + 1)} />
              </a>
            ))}
          </div>
        </div>
      )}
      {details.backTtn != null && <p>{t.backTtn(details.backTtn)}</p>}
      {details.exchangeTtn != null && (
        <p>{returnsTexts.exchangeTtn(details.exchangeTtn)}</p>
      )}
      {details.refunds.map((refund, index) => (
        <p key={index} className={styles.muted}>
          {formatOrderDate(refund.at)} · {formatPrice(refund.amountUah)} ·{" "}
          {t.liqpay(refund.result)}
        </p>
      ))}
      <p className={styles.label}>{t.history}</p>
      <ol className={css.history}>
        {details.history.map((entry, index) => (
          <li key={index}>
            {formatOrderDate(entry.at)} · {returnsTexts.statuses[entry.to]} (
            {t.actors[entry.actor]}){entry.note != null && ` · ${entry.note}`}
          </li>
        ))}
      </ol>
    </div>
  );
}
