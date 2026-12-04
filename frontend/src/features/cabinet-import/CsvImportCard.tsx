import { useId, useRef } from "react";
import { Link } from "react-router";
import type { CsvImportReport, ErrorCode } from "../../api/types";
import { errorCodeOf } from "../../shared/errors";
import {
  csvImportTexts as t,
  csvInstructionTexts,
} from "../../shared/messages.uk";
import {
  reportLines,
  rowErrorText,
  uploadErrorText,
  useCsvUpload,
} from "./csvImport";
import { categoryNames, downloadText, templateCsv } from "./csvTemplate";
import styles from "./CsvImportCard.module.css";

/**
 * «Імпорт з таблиці (CSV)» (ADR-0017, addendum 2026-12-02 (3)): the template and its
 * instruction to download, the file to upload, and the report of the upload. On /brand it links
 * to the products; on /brand/products the list below shows the new drafts and «Опублікувати всі
 * чернетки».
 */
export function CsvImportCard({ onProductsPage }: { onProductsPage: boolean }) {
  const upload = useCsvUpload();
  return (
    <CsvImportView
      onProductsPage={onProductsPage}
      uploading={upload.isPending}
      report={upload.data ?? null}
      errorCode={upload.isError ? errorCodeOf(upload.error) : null}
      onFile={(file) => upload.mutate(file)}
      onTemplate={() =>
        downloadText(
          t.templateFileName,
          templateCsv(),
          "text/csv;charset=utf-8",
        )
      }
    />
  );
}

export interface CsvImportViewProps {
  onProductsPage: boolean;
  uploading: boolean;
  report: CsvImportReport | null;
  errorCode: ErrorCode | null;
  onFile: (file: File) => void;
  onTemplate: () => void;
}

export function CsvImportView({
  onProductsPage,
  uploading,
  report,
  errorCode,
  onFile,
  onTemplate,
}: CsvImportViewProps) {
  const titleId = useId();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  // «Інструкція» opens the rules right here on the page (nothing is downloaded).
  const howTo = useRef<HTMLDetailsElement>(null);
  const openHowTo = () => {
    const details = howTo.current;
    if (details === null) return;
    details.open = true;
    details.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.title}>
        {t.title}
      </h2>
      <p className={styles.text}>{t.intro}</p>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.upload}
          disabled={uploading}
          aria-busy={uploading || undefined}
          onClick={() => input.current?.click()}
        >
          {uploading ? t.uploading : t.uploadFile}
        </button>
        <input
          ref={input}
          id={inputId}
          className={styles.visuallyHidden}
          type="file"
          accept=".csv,text/csv"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            // The same file can be chosen again after fixing it.
            event.target.value = "";
            if (file) onFile(file);
          }}
        />
        <button type="button" className={styles.secondary} onClick={onTemplate}>
          {t.downloadTemplate}
        </button>
        <button type="button" className={styles.linkButton} onClick={openHowTo}>
          {t.downloadInstruction}
        </button>
      </div>

      <details ref={howTo} className={styles.howTo}>
        <summary>{t.howTo}</summary>
        <ul className={styles.rules}>
          {csvInstructionTexts.rules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
        <p className={styles.small}>{csvInstructionTexts.categoriesTitle}</p>
        <ul className={styles.categories}>
          {categoryNames().map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      </details>

      <div aria-live="polite" className={styles.result}>
        {errorCode !== null && !uploading && (
          <p className={styles.error} role="alert">
            {uploadErrorText(errorCode)}
          </p>
        )}
        {report !== null && !uploading && errorCode === null && (
          <CsvReport report={report} onProductsPage={onProductsPage} />
        )}
      </div>
    </section>
  );
}

function CsvReport({
  report,
  onProductsPage,
}: {
  report: CsvImportReport;
  onProductsPage: boolean;
}) {
  return (
    <div className={styles.report}>
      <h3 className={styles.reportTitle}>{t.reportTitle}</h3>
      <ul className={styles.lines}>
        {reportLines(report).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {report.errors.length > 0 && (
        <>
          <p className={styles.errorsTitle}>{t.errorsTitle}</p>
          <ul className={styles.errors}>
            {report.errors.map((error, index) => (
              <li key={`${error.row}-${error.code}-${index}`}>
                {rowErrorText(error)}
              </li>
            ))}
          </ul>
        </>
      )}
      {report.created > 0 &&
        (onProductsPage ? (
          <p className={styles.small}>{t.nextStep}</p>
        ) : (
          <p className={styles.small}>
            <Link to="/brand/products">{t.goToProducts}</Link>
          </p>
        ))}
    </div>
  );
}
