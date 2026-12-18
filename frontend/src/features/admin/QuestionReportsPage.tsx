import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import type {
  QuestionReport,
  QuestionReportAction,
  QuestionReportStatus,
} from "../../api/types";
import styles from "../../shared/cart/shop.module.css";
import { useDocumentTitle } from "../../shared/documentTitle";
import { errorMessage } from "../../shared/errors";
import { adminQuestionTexts as t, questionTexts } from "../../shared/messages";
import { formatMessageTime } from "../../shared/questions/questionLogic";
import {
  adminQuestionReportsKey,
  getQuestionReports,
  resolveQuestionReport,
} from "../../shared/questions/questionsApi";

/** «Скарги на питання» (ADR-0035): /admin/questions, ?status=RESOLVED for the reviewed ones. */

export const REPORT_TABS: readonly QuestionReportStatus[] = [
  "OPEN",
  "RESOLVED",
];

export function reportTabOf(value: string | null): QuestionReportStatus {
  return value === "RESOLVED" ? "RESOLVED" : "OPEN";
}

/** One report, without hooks: who reported, the message as plain text, the decision buttons. */
export function QuestionReportCard({
  report,
  busy,
  onResolve,
}: {
  report: QuestionReport;
  busy: boolean;
  onResolve: (action: QuestionReportAction) => void;
}) {
  return (
    <li className={styles.panel}>
      <div className={styles.row}>
        <strong>{t.product(report.productName, report.brandName)}</strong>
        <span className={styles.badge}>
          {report.resolution
            ? t.resolutions[report.resolution]
            : t.reporter[report.reporterType]}
        </span>
      </div>
      <p className={styles.muted}>
        {questionTexts.topics[report.topic]} · {t.author[report.message.author]}{" "}
        · {formatMessageTime(report.message.createdAt)}
      </p>
      {/* The reported text as text: React escapes it, links and phones stay plain. */}
      <blockquote
        style={{ margin: 0, whiteSpace: "pre-line", overflowWrap: "anywhere" }}
      >
        {report.message.text}
      </blockquote>
      {report.message.hiddenAt && (
        <p className={styles.muted}>{t.hiddenNote}</p>
      )}
      {report.reason && (
        <p className={styles.muted}>{t.reason(report.reason)}</p>
      )}
      <p className={styles.muted}>
        {t.reporter[report.reporterType]} ·{" "}
        {formatMessageTime(report.createdAt)}
        {report.reportsCount > 1 && ` · ${t.count(report.reportsCount)}`}
      </p>
      {report.status === "OPEN" && (
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.secondary}
            disabled={busy}
            onClick={() => onResolve("DISMISS")}
          >
            {t.dismiss}
          </button>
          <button
            type="button"
            className={styles.primary}
            disabled={busy}
            onClick={() => onResolve("HIDE")}
          >
            {t.hide}
          </button>
        </div>
      )}
    </li>
  );
}

export function AdminQuestionReportsPage() {
  useDocumentTitle(`${t.title} — FULLA`);
  const [params] = useSearchParams();
  const tab = reportTabOf(params.get("status"));
  const queryClient = useQueryClient();
  const reports = useQuery({
    queryKey: [...adminQuestionReportsKey, tab],
    queryFn: () => getQuestionReports(tab),
  });
  const resolve = useMutation({
    mutationFn: (input: { id: string; action: QuestionReportAction }) =>
      resolveQuestionReport(input.id, input.action),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: adminQuestionReportsKey }),
  });
  return (
    <div className={`${styles.page} ${styles.wide}`}>
      <h1 className={styles.title}>{t.title}</h1>
      <nav className={styles.actions} aria-label={t.title}>
        {REPORT_TABS.map((key) => (
          <Link
            key={key}
            to={
              key === "OPEN"
                ? "/admin/questions"
                : "/admin/questions?status=RESOLVED"
            }
            className={key === tab ? styles.primary : styles.secondary}
            aria-current={key === tab ? "page" : undefined}
          >
            {t.tabs[key]}
          </Link>
        ))}
      </nav>
      {reports.isPending && <p role="status">{questionTexts.loading}</p>}
      {reports.isError && <p role="alert">{errorMessage(reports.error)}</p>}
      {resolve.isError && <p role="alert">{errorMessage(resolve.error)}</p>}
      {reports.data?.length === 0 && <p className={styles.muted}>{t.empty}</p>}
      <ul className={styles.list}>
        {reports.data?.map((report) => (
          <QuestionReportCard
            key={report.id}
            report={report}
            busy={resolve.isPending}
            onResolve={(action) => resolve.mutate({ id: report.id, action })}
          />
        ))}
      </ul>
    </div>
  );
}
