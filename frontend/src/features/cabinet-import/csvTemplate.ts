import { CATEGORY_KEYS } from "../../shared/categories";
import {
  categoryLabels,
  csvInstructionTexts as t,
} from "../../shared/messages";

/**
 * The CSV template of the brand import (ADR-0017, addendum 2026-12-02 (3)): the columns in the
 * backend's order (CsvProducts.Column, CsvProductsTest checks the same header), required ones
 * marked with «*». Built in the browser: no endpoint.
 */
export const TEMPLATE_COLUMNS = [
  "Артикул*",
  "Назва*",
  "Опис",
  "Категорія*",
  "Ціна (грн)*",
  "Стара ціна (грн)",
  "Розміри в наявності",
  "Усі розміри",
  "Колір",
  "Посилання*",
  "Фото 1*",
  "Фото 2",
  "Фото 3",
  "Фото 4",
  "Фото 5",
  // Last, so older files keep their column positions.
  "Акція до",
] as const;

/** One filled example row, so the brand sees the formats. */
export const TEMPLATE_EXAMPLE = [
  "SUK-001",
  "Сукня льняна міді",
  "Льон 100%, пошита в Україні",
  categoryLabels.dresses,
  "2400",
  "2900",
  "S, M",
  "XS, S, M, L",
  "бежевий",
  "https://instagram.com/your.brand",
  "https://example.com/photos/suk-001.jpg",
  "",
  "",
  "",
  "",
  "2026-12-31",
] as const;

/** A field as CSV: quoted when it has a separator, a quote or a line break. */
export function csvField(value: string): string {
  return /[",;\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * The template file: UTF-8 with a byte order mark (Excel then shows the Cyrillic right),
 * «,» between fields, CRLF line ends.
 */
export function templateCsv(): string {
  return (
    "﻿" +
    [TEMPLATE_COLUMNS, TEMPLATE_EXAMPLE]
      .map((row) => row.map(csvField).join(","))
      .join("\r\n") +
    "\r\n"
  );
}

/** The category names a file may use, in display order. */
export function categoryNames(): string[] {
  return CATEGORY_KEYS.map((key) => categoryLabels[key]);
}

/** The instruction as plain text (the .txt download). */
export function instructionText(): string {
  return [
    t.title,
    "",
    ...t.rules.map((rule) => `• ${rule}`),
    "",
    t.categoriesTitle,
    ...categoryNames().map((name) => `  – ${name}`),
    "",
  ].join("\r\n");
}

/** Offers a text as a file to save (a Blob link, nothing leaves the browser). */
export function downloadText(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
