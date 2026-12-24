import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import type { ReturnDetails } from "../../api/types";
import { useAppConfig } from "../../shared/appConfig";
import { formatOrderDate } from "../../shared/cart/OrderDetailsView";
import { ConfirmDialog } from "../../shared/ConfirmDialog";
import { accountPath } from "../../shared/accountTabs";
import { useDocumentTitle } from "../../shared/documentTitle";
import { errorMessage } from "../../shared/errors";
import { returnsTexts as t } from "../../shared/messages";
import { NotFoundPage } from "../../shared/NotFoundPage";
import { formatPrice } from "../../shared/price";
import { isValidTtn, normalizeTtn } from "../orders/api";
import {
  actOnReturn,
  eligibleReturnsKey,
  getReturn,
  returnsKey,
  type BuyerReturnAction,
} from "./api";
import { buyerActions, timelineSteps } from "./logic";
import { StatusBadge } from "./ReturnsPage";
import styles from "./Returns.module.css";

/** /returns/:id: one request of the buyer (behind RequireBuyer; another buyer's is a 404). */
export function ReturnDetailsPage() {
  const { id = "" } = useParams();
  const config = useAppConfig();
  const enabled = config.data?.checkoutEnabled === true;
  const queryClient = useQueryClient();
  const details = useQuery({
    queryKey: [...returnsKey, id],
    queryFn: () => getReturn(id),
    enabled,
    retry: false,
  });
  const act = useMutation({
    mutationFn: (action: BuyerReturnAction) => actOnReturn(id, action),
    onSuccess: (updated) => {
      queryClient.setQueryData([...returnsKey, id], updated);
      void queryClient.invalidateQueries({ queryKey: returnsKey, exact: true });
      void queryClient.invalidateQueries({ queryKey: eligibleReturnsKey });
    },
  });
  const title =
    details.data === undefined
      ? t.title
      : t.requestTitle(
          t.typeNames[details.data.type],
          details.data.orderNumber,
        );
  useDocumentTitle(`${title} — FULLA`);

  if (config.isPending) return <p role="status">{t.loading}</p>;
  if (!enabled || details.isError) return <NotFoundPage />;
  if (details.data === undefined) return <p role="status">{t.loading}</p>;
  return (
    <ReturnDetailsView
      details={details.data}
      pending={act.isPending}
      error={act.isError ? errorMessage(act.error) : null}
      onAction={(action) => act.mutate(action)}
    />
  );
}

/** The page of one request (the tests render it in node). */
export function ReturnDetailsView({
  details,
  pending,
  error,
  onAction,
}: {
  details: ReturnDetails;
  pending: boolean;
  error: string | null;
  onAction: (action: BuyerReturnAction) => void;
}) {
  const id = useId();
  const [ttn, setTtn] = useState("");
  const [ttnTried, setTtnTried] = useState(false);
  const [disputeComment, setDisputeComment] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const can = buyerActions(details.status);
  const steps = timelineSteps(details);
  const cleanTtn = normalizeTtn(ttn);
  const ttnInvalid = ttnTried && !isValidTtn(cleanTtn);

  const sendTtn = (event: FormEvent) => {
    event.preventDefault();
    setTtnTried(true);
    if (!isValidTtn(cleanTtn)) return;
    onAction({ kind: "ship-back", ttn: cleanTtn });
  };

  return (
    <section className={styles.page} aria-labelledby={`${id}-title`}>
      <Link to={accountPath("returns")} className={styles.link}>
        ← {t.backToList}
      </Link>
      <div className={styles.row}>
        <h1 id={`${id}-title`} className={styles.title}>
          {t.requestTitle(t.typeNames[details.type], details.orderNumber)}
        </h1>
        <StatusBadge status={details.status} />
      </div>
      <p className={styles.muted}>
        {details.brandName} · {t.from(formatOrderDate(details.createdAt))}
      </p>

      <div className={styles.card}>
        <h2 className={styles.subtitle}>{t.nextTitle}</h2>
        <p className={styles.text}>{t.next[details.status]}</p>
        {details.status === "REJECTED" && details.rejectReason != null && (
          <p className={styles.text}>{t.rejectReason(details.rejectReason)}</p>
        )}
        {details.adminComment != null && (
          <p className={styles.text}>{t.adminComment(details.adminComment)}</p>
        )}

        {can.shipBack && (
          <>
            <ReturnAddressBlock details={details} />
            <p className={styles.payer} role="note">
              {t.payerLine(t.payer[details.shippingPayer])}
            </p>
            <form className={styles.inline} onSubmit={sendTtn} noValidate>
              <label className={styles.label}>
                {t.ttnLabel}
                <input
                  className={styles.field}
                  name="ttn"
                  inputMode="numeric"
                  autoComplete="off"
                  value={ttn}
                  aria-invalid={ttnInvalid}
                  aria-describedby={`${id}-ttn-hint`}
                  onChange={(e) => setTtn(e.target.value)}
                />
                <span
                  id={`${id}-ttn-hint`}
                  className={ttnInvalid ? styles.error : styles.muted}
                >
                  {t.ttnHint}
                </span>
              </label>
              <button
                type="submit"
                className={styles.primary}
                disabled={pending}
              >
                {t.ttnSubmit}
              </button>
            </form>
          </>
        )}
        {details.backTtn != null && (
          <p className={styles.text}>{t.backTtn(details.backTtn)}</p>
        )}
        {details.exchangeTtn != null && (
          <p className={styles.text}>{t.exchangeTtn(details.exchangeTtn)}</p>
        )}
        {details.type === "RETURN" && details.refundAmountUah > 0 && (
          <p className={styles.text}>
            {t.refundAmount(formatPrice(details.refundAmountUah))}
          </p>
        )}

        {can.dispute && (
          <form
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault();
              onAction({ kind: "dispute", comment: disputeComment });
            }}
          >
            <label className={styles.label}>
              {t.disputeLabel}
              <textarea
                className={styles.textarea}
                maxLength={500}
                value={disputeComment}
                onChange={(e) => setDisputeComment(e.target.value)}
              />
            </label>
            <button type="submit" className={styles.primary} disabled={pending}>
              {t.dispute}
            </button>
          </form>
        )}

        {error !== null && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        {can.cancel && (
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.danger}
              disabled={pending}
              onClick={() => setConfirmCancel(true)}
            >
              {t.cancel}
            </button>
          </div>
        )}
      </div>

      <div className={styles.card}>
        <h2 className={styles.subtitle}>{t.timeline}</h2>
        <ol className={styles.timeline}>
          {steps.map((step, index) => (
            <li
              key={`${step.status}-${index}`}
              className={styles.step}
              data-done={step.done ? "" : undefined}
              data-current={step.current ? "" : undefined}
              aria-current={step.current ? "step" : undefined}
            >
              <span className={styles.dot} aria-hidden="true" />
              <span className={styles.stepLabel}>
                {t.statuses[step.status]}
                <span className={styles.visuallyHidden}>
                  {" "}
                  ({step.done ? t.stepDone : t.stepNext})
                </span>
              </span>
              {step.at !== undefined && (
                <span className={styles.muted}>{formatOrderDate(step.at)}</span>
              )}
            </li>
          ))}
        </ol>
      </div>

      <div className={styles.card}>
        <h2 className={styles.subtitle}>{t.details}</h2>
        <ul className={styles.list}>
          {details.items.map((line) => (
            <li key={line.orderItemId} className={styles.row}>
              <span className={styles.strong}>
                {line.productName} ·{" "}
                {[line.size, line.color].filter(Boolean).join(" · ")} ×{" "}
                {line.quantity}
                {line.exchangeSize != null &&
                  ` → ${t.exchangeFor(
                    [line.exchangeSize, line.exchangeColor]
                      .filter(Boolean)
                      .join(" · "),
                  )}`}
              </span>
              <span>{formatPrice(line.unitPriceUah)}</span>
            </li>
          ))}
        </ul>
        <p className={styles.text}>
          {t.reason}: {t.reasons[details.reason]}
        </p>
        {details.comment != null && (
          <p className={styles.text}>
            {t.yourComment}: {details.comment}
          </p>
        )}
        {details.photos.length > 0 && (
          <div className={styles.form}>
            <span className={styles.muted}>{t.yourPhotos}</span>
            <div className={styles.gallery}>
              {details.photos.map((url, index) => (
                <img key={url} src={url} alt={t.photoAlt(index + 1)} />
              ))}
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmCancel}
        title={t.cancelQuestion}
        confirmLabel={t.cancelConfirm}
        cancelLabel={t.cancelKeep}
        onConfirm={() => {
          setConfirmCancel(false);
          onAction({ kind: "cancel" });
        }}
        onCancel={() => setConfirmCancel(false)}
      />
    </section>
  );
}

/** «Адреса відділення бренду», or a note that the brand will send it. */
function ReturnAddressBlock({ details }: { details: ReturnDetails }) {
  const address = details.returnAddress;
  return (
    <div className={styles.form}>
      <h3 className={styles.strong}>{t.addressTitle}</h3>
      {address == null ? (
        <p className={styles.muted}>{t.addressMissing}</p>
      ) : (
        <dl className={styles.address}>
          <dt>{t.city}</dt>
          <dd>{address.city}</dd>
          <dt>{t.warehouse}</dt>
          <dd>{address.warehouse}</dd>
          <dt>{t.recipient}</dt>
          <dd>{address.recipient}</dd>
          <dt>{t.phone}</dt>
          <dd>
            <a href={`tel:${address.phone}`} className={styles.link}>
              {address.phone}
            </a>
          </dd>
        </dl>
      )}
    </div>
  );
}
