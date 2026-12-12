import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import type { BrandCard, CsvImportReport } from "../../api/types";
import { CATEGORY_KEYS } from "../../shared/categories";
import { categoryLabels, messages } from "../../shared/messages";
import { displayStatus } from "../cabinet-products/productList";
import { CsvImportView, type CsvImportViewProps } from "./CsvImportCard";
import { reportLines, rowErrorText } from "./csvImport";
import {
  TEMPLATE_COLUMNS,
  TEMPLATE_EXAMPLE,
  csvField,
  instructionText,
  templateCsv,
} from "./csvTemplate";

// Brand CSV import (ADR-0017, addendum 2026-12-02 (3)): the template, the report and the list.

const report: CsvImportReport = {
  rows: 20,
  created: 15,
  updated: 2,
  unchanged: 0,
  skipped: 3,
  notInFile: 1,
  unpublished: 1,
  photosUnchecked: 0,
  errors: [
    { row: 12, column: "Ціна (грн)", code: "NO_PRICE" },
    { row: 15, column: "Фото 1", code: "PHOTO_NOT_IMAGE" },
    { row: 20, column: "Категорія", code: "UNKNOWN_CATEGORY" },
  ],
};

describe("the CSV template", () => {
  it("has the backend's columns in its order, required ones with a star", () => {
    // The same header as CsvProductsTest#templateMarksTheRequiredColumns (with «;» there).
    expect(TEMPLATE_COLUMNS.join(";")).toBe(
      "Артикул*;Назва*;Опис;Категорія*;Ціна (грн)*;Стара ціна (грн);" +
        "Розміри в наявності;Усі розміри;Колір;Посилання*;Фото 1*;Фото 2;Фото 3;Фото 4;Фото 5;Акція до",
    );
    expect(TEMPLATE_EXAMPLE).toHaveLength(TEMPLATE_COLUMNS.length);
  });

  it("is UTF-8 with a byte order mark and quotes fields with commas", () => {
    const csv = templateCsv();
    expect(csv.startsWith("﻿Артикул*,Назва*,")).toBe(true);
    expect(csv).toContain('"S, M","XS, S, M, L"');
    expect(csv.endsWith("\r\n")).toBe(true);
    expect(csv.split("\r\n")).toHaveLength(3);
    expect(csvField('a "b"')).toBe('"a ""b"""');
    expect(csvField("plain")).toBe("plain");
  });

  it("the instruction names every category and the required columns", () => {
    const text = instructionText();
    for (const key of CATEGORY_KEYS)
      expect(text).toContain(categoryLabels[key]);
    expect(text).toContain(
      "Артикул, Назва, Категорія, Ціна (грн), Посилання, Фото 1",
    );
    expect(text).toContain("«1 200» або «1200,00»");
  });
});

describe("the report of an upload", () => {
  it("says each problem with its row: «рядок 12: немає ціни»", () => {
    expect(report.errors.map(rowErrorText)).toEqual([
      "рядок 12: немає ціни",
      "рядок 15: «Фото 1»: фото не відкривається як зображення",
      "рядок 20: невідома категорія",
    ]);
    expect(
      rowErrorText({ row: 1, column: "Ціна (грн)", code: "MISSING_COLUMN" }),
    ).toBe("рядок 1: немає колонки «Ціна (грн)»");
  });

  it("lists the counts, leaving out the zero ones", () => {
    expect(reportLines(report)).toEqual([
      "Нових чернеток: 15",
      "Оновлено: 2",
      "Рядків з помилками пропущено: 3",
      "Немає у файлі: 1 (знято з публікації: 1) — нічого не видалено",
    ]);
  });

  const props: CsvImportViewProps = {
    onProductsPage: true,
    uploading: false,
    report: null,
    errorCode: null,
    onFile: () => {},
    onTemplate: () => {},
  };
  const render = (overrides: Partial<CsvImportViewProps>) =>
    renderToString(
      <MemoryRouter>
        <CsvImportView {...props} {...overrides} />
      </MemoryRouter>,
    );

  it("offers the template, the instruction and the upload", () => {
    const html = render({});
    expect(html).toContain("Завантажити шаблон");
    expect(html).toContain("Завантажити файл");
    expect(html).toContain("Інструкція");
    expect(html).not.toContain(".txt");
    expect(html).toContain('accept=".csv,text/csv"');
    expect(html).not.toContain("Результат імпорту");
  });

  it("shows the report with the rows to fix and the next step", () => {
    const html = render({ report });
    expect(html).toContain("Результат імпорту");
    expect(html).toContain("рядок 12: немає ціни");
    expect(html).toContain("Опублікувати всі чернетки");
    expect(render({ report, onProductsPage: false })).toContain(
      'href="/brand/products"',
    );
  });

  it("a refused file is said once, as an alert", () => {
    const html = render({ errorCode: "CSV_INVALID" });
    expect(html).toContain('role="alert"');
    expect(html).toContain(messages.CSV_INVALID.slice(0, 30));
  });

  it("while uploading the button says so and is disabled", () => {
    const html = render({ uploading: true, report });
    expect(html).toContain("Завантажуємо й перевіряємо…");
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Завантажуємо/);
    expect(html).not.toContain("Результат імпорту");
  });
});

describe("a CSV card the last file left out", () => {
  const card: BrandCard = {
    id: "c1",
    name: "Сорочка",
    brandName: "Lileya",
    priceUah: 1800,
    photoUrl: "https://cdn.example/a.jpg",
    productUrl: "https://t.me/lileya",
    category: "shirts",
    photoImageId: null,
    status: "DRAFT",
    publishedAt: null,
    createdAt: "2026-12-02T10:00:00Z",
    notOnSiteSince: "2026-12-02T11:00:00Z",
    importSource: "CSV",
  };

  it("is «Немає у файлі», a site card stays «Немає на сайті»", () => {
    expect(displayStatus(card)).toBe("NOT_IN_FILE");
    expect(displayStatus({ ...card, importSource: "SITE" })).toBe(
      "NOT_ON_SITE",
    );
    expect(displayStatus({ ...card, notOnSiteSince: undefined })).toBe("DRAFT");
  });
});
