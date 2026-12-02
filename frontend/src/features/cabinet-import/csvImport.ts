import { useMutation, useQueryClient } from "@tanstack/react-query";
import { uploadProductsCsv } from "../../api/client";
import type { CsvImportReport, CsvRowError, ErrorCode } from "../../api/types";
import { csvImportTexts as t, messages } from "../../shared/messages.uk";
import { refreshAfterPublishChange } from "../cabinet-products/queries";

/** «рядок 12: немає ціни» for one problem of the file. */
export function rowErrorText(error: CsvRowError): string {
  return t.rowError(error.row, t.rowCodes[error.code](error.column ?? ""));
}

/** The report's count lines, without the zero ones (created is always shown). */
export function reportLines(report: CsvImportReport): string[] {
  const lines = [t.created(report.created)];
  if (report.updated > 0) lines.push(t.updated(report.updated));
  if (report.unchanged > 0) lines.push(t.unchanged(report.unchanged));
  if (report.skipped > 0) lines.push(t.skipped(report.skipped));
  if (report.notInFile > 0)
    lines.push(t.notInFile(report.notInFile, report.unpublished));
  if (report.photosUnchecked > 0)
    lines.push(t.photosUnchecked(report.photosUnchecked));
  return lines;
}

/** The text of a refused upload (the whole file): 400 CSV_INVALID, 409, 429, no connection. */
export function uploadErrorText(code: ErrorCode): string {
  return messages[code];
}

/**
 * POST /api/brand/import/csv. After it the cabinet list (new drafts, «Немає у файлі»), the
 * feed and the brand tiles are read again: the upload may have unpublished cards.
 */
export function useCsvUpload() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => uploadProductsCsv(file),
    onSettled: () => refreshAfterPublishChange(queryClient),
  });
}
