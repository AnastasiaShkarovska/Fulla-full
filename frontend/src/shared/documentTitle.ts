import { useEffect } from "react";

/** Sets the tab title; returns how to put the previous one back. */
export function applyDocumentTitle(
  title: string,
  doc: Pick<Document, "title"> = document,
): () => void {
  const previous = doc.title;
  doc.title = title;
  return () => {
    doc.title = previous;
  };
}

/** The page's tab title while it is shown («Мій кабінет — FULLA»). */
export function useDocumentTitle(title: string): void {
  useEffect(() => applyDocumentTitle(title), [title]);
}
