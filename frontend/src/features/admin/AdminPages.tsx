import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import {
  Link,
  Navigate,
  Outlet,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router";
import type { ReturnDetails, ReturnStatus } from "../../api/types";
import { formatOrderDate } from "../../shared/cart/OrderDetailsView";
import styles from "../../shared/cart/shop.module.css";
import { useDocumentTitle } from "../../shared/documentTitle";
import { errorMessage } from "../../shared/errors";
import {
  adminTexts as t,
  commonTexts,
  returnsTexts,
} from "../../shared/messages";
import { NotFoundPage } from "../../shared/NotFoundPage";
import { formatPrice } from "../../shared/price";
import { sessionQueryKey, useSession } from "../../shared/session";
import { BrandReturnDetailsView } from "../cabinet-returns/BrandReturnsPage";
import { lineLabel } from "../cabinet-returns/logic";
import css from "../cabinet-returns/BrandReturns.module.css";
import {
  adminLogin,
  adminReturnsKey,
  getAdminReturn,
  getAdminReturns,
  resolveReturn,
} from "./api";

/** The administrator's pages (ADR-0034): /admin/login, /admin/returns, /admin/returns/:id. */

/** Route wrapper: without an admin session, the admin login (the server stays the authority). */
export function RequireAdmin() {
  const session = useSession();
  if (session.data === undefined) {
    if (session.isPending) return <p>{commonTexts.loading}</p>;
    return <p role="alert">{errorMessage(session.error)}</p>;
  }
  if (session.data.accountType !== "ADMIN")
    return <Navigate to="/admin/login" replace />;
  return <Outlet />;
}

export function AdminLoginPage() {
  useDocumentTitle(`${t.loginTitle} — FULLA`);
  const id = useId();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const login = useMutation({
    mutationFn: adminLogin,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: sessionQueryKey });
      void navigate("/admin/returns");
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    login.mutate({ email, password });
  };
  return (
    <div className={`${styles.page} ${styles.narrow}`}>
      <h1 className={styles.title}>{t.loginTitle}</h1>
      <form className={`${styles.panel} ${styles.fields}`} onSubmit={submit}>
        <label className={styles.field} htmlFor={`${id}-email`}>
          <span className={styles.label}>{t.email}</span>
          <input
            id={`${id}-email`}
            className={styles.input}
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className={styles.field} htmlFor={`${id}-password`}>
          <span className={styles.label}>{t.password}</span>
          <input
            id={`${id}-password`}
            className={styles.input}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {login.isError && (
          <p role="alert" className={styles.fieldError}>
            {errorMessage(login.error)}
          </p>
        )}
        <div className={styles.actions}>
          <button
            type="submit"
            className={styles.primary}
            disabled={login.isPending}
          >
            {login.isPending ? t.loggingIn : t.login}
          </button>
        </div>
      </form>
    </div>
  );
}

/** The tabs of /admin/returns: everything, the disputes to decide, the failed refunds. */
export const ADMIN_TABS = ["ALL", "DISPUTE", "REFUND_FAILED"] as const;
export type AdminTab = (typeof ADMIN_TABS)[number];

export function adminTabOf(value: string | null): AdminTab {
  return (ADMIN_TABS as readonly (string | null)[]).includes(value)
    ? (value as AdminTab)
    : "ALL";
}

export function AdminReturnsPage() {
  useDocumentTitle(`${t.returnsTitle} — FULLA`);
  const [params] = useSearchParams();
  const tab = adminTabOf(params.get("status"));
  const status: ReturnStatus | null = tab === "ALL" ? null : tab;
  const requests = useQuery({
    queryKey: [...adminReturnsKey, tab],
    queryFn: () => getAdminReturns(status),
  });
  return (
    <div className={`${styles.page} ${styles.wide}`}>
      <h1 className={styles.title}>{t.returnsTitle}</h1>
      <nav className={styles.actions} aria-label={t.returnsTitle}>
        {ADMIN_TABS.map((key) => (
          <Link
            key={key}
            to={
              key === "ALL" ? "/admin/returns" : `/admin/returns?status=${key}`
            }
            className={key === tab ? styles.primary : styles.secondary}
            aria-current={key === tab ? "page" : undefined}
          >
            {t.tabs[key]}
          </Link>
        ))}
      </nav>
      {requests.isPending && <p role="status">{t.loading}</p>}
      {requests.isError && <p role="alert">{errorMessage(requests.error)}</p>}
      {requests.data?.length === 0 && <p className={styles.muted}>{t.empty}</p>}
      <ul className={styles.list}>
        {requests.data?.map((request) => (
          <li key={request.id} className={styles.panel}>
            <div className={styles.row}>
              <Link
                to={`/admin/returns/${encodeURIComponent(request.id)}`}
                className={styles.link}
              >
                {t.card(request.orderNumber, request.brandName)} ·{" "}
                {returnsTexts.typeNames[request.type]}
              </Link>
              <span className={styles.badge}>
                {returnsTexts.statuses[request.status]}
              </span>
            </div>
            <ul className={css.lines}>
              {request.items.map((line, index) => (
                <li key={index}>{lineLabel(line)}</li>
              ))}
            </ul>
            <p className={styles.muted}>
              {returnsTexts.reasons[request.reason]} ·{" "}
              {formatOrderDate(request.createdAt)}
              {request.type === "RETURN" &&
                ` · ${formatPrice(request.refundAmountUah)}`}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AdminReturnPage() {
  const { id = "" } = useParams();
  const queryClient = useQueryClient();
  const details = useQuery({
    queryKey: [...adminReturnsKey, "one", id],
    queryFn: () => getAdminReturn(id),
    retry: false,
  });
  const resolve = useMutation({
    mutationFn: (body: { decision: "APPROVE" | "REJECT"; comment: string }) =>
      resolveReturn(id, {
        decision: body.decision,
        ...(body.comment.trim() === "" ? {} : { comment: body.comment.trim() }),
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData([...adminReturnsKey, "one", id], updated);
      void queryClient.invalidateQueries({ queryKey: adminReturnsKey });
    },
  });
  useDocumentTitle(`${t.returnsTitle} — FULLA`);
  if (details.isError) return <NotFoundPage />;
  if (details.data === undefined) return <p role="status">{t.loading}</p>;
  return (
    <AdminReturnView
      details={details.data}
      busy={resolve.isPending}
      error={resolve.isError ? errorMessage(resolve.error) : null}
      onResolve={(decision, comment) => resolve.mutate({ decision, comment })}
    />
  );
}

/** One request for the administrator, with the decision while it is in DISPUTE. */
export function AdminReturnView({
  details,
  busy,
  error,
  onResolve,
}: {
  details: ReturnDetails;
  busy: boolean;
  error: string | null;
  onResolve: (decision: "APPROVE" | "REJECT", comment: string) => void;
}) {
  const id = useId();
  const [comment, setComment] = useState("");
  return (
    <div className={`${styles.page} ${styles.wide}`}>
      <Link to="/admin/returns" className={styles.link}>
        ← {t.back}
      </Link>
      <h1 className={styles.title}>
        {t.card(details.orderNumber, details.brandName)}
        <span className={styles.badge}>
          {returnsTexts.statuses[details.status]}
        </span>
      </h1>
      <div className={styles.panel}>
        <p>
          {returnsTexts.typeNames[details.type]} ·{" "}
          {returnsTexts.reasons[details.reason]}
          {details.type === "RETURN" &&
            ` · ${formatPrice(details.refundAmountUah)}`}
        </p>
        <ul className={css.lines}>
          {details.items.map((line) => (
            <li key={line.orderItemId}>
              {lineLabel({
                productName: line.productName,
                size: line.size,
                color: line.color,
                quantity: line.quantity,
                exchangeSize: line.exchangeSize,
                exchangeColor: line.exchangeColor,
              })}
            </li>
          ))}
        </ul>
        {details.rejectReason != null && (
          <p>{returnsTexts.rejectReason(details.rejectReason)}</p>
        )}
        {details.disputeComment != null && (
          <p>{t.disputeComment(details.disputeComment)}</p>
        )}
        {details.adminComment != null && (
          <p>{returnsTexts.adminComment(details.adminComment)}</p>
        )}
        <BrandReturnDetailsView details={details} />
      </div>

      {details.status === "DISPUTE" && (
        <section
          className={`${styles.panel} ${styles.fields}`}
          aria-labelledby={`${id}-decision`}
        >
          <h2 id={`${id}-decision`} className={styles.subtitle}>
            {t.decisionTitle}
          </h2>
          <label className={styles.field}>
            <span className={styles.label}>{t.decisionComment}</span>
            <textarea
              className={styles.input}
              maxLength={500}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </label>
          {error !== null && (
            <p role="alert" className={styles.fieldError}>
              {error}
            </p>
          )}
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.primary}
              disabled={busy}
              title={t.forBuyerHint}
              onClick={() => onResolve("APPROVE", comment)}
            >
              {t.forBuyer}
            </button>
            <button
              type="button"
              className={styles.secondary}
              disabled={busy}
              title={t.forBrandHint}
              onClick={() => onResolve("REJECT", comment)}
            >
              {t.forBrand}
            </button>
          </div>
          <p className={styles.muted}>
            {t.forBuyer}: {t.forBuyerHint} {t.forBrand}: {t.forBrandHint}
          </p>
        </section>
      )}
    </div>
  );
}
