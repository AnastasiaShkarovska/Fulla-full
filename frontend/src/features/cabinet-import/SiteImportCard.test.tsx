import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import type {
  BrandProfileResponse,
  ErrorCode,
  ImportStatus,
} from "../../api/types";
import { messages, siteImportTexts } from "../../shared/messages.uk";
import { SiteImportView, type SiteImportViewProps } from "./SiteImportCard";

const TOKEN = "0123456789abcdef0123456789abcdef";

const unverified: BrandProfileResponse = {
  contactName: "Олена",
  name: "Goldi",
  websiteUrl: "https://goldi.ua",
  logoImageId: null,
  logoUrl: null,
  logoDisplayUrl: null,
  consentGiven: true,
  consentGivenAt: "2026-11-20T10:00:00Z",
  consentText: "Згода",
  state: "CONSENTED",
  feedUrl: null,
  siteDomain: null,
  siteVerifiedAt: null,
  verificationToken: TOKEN,
};

const verified: BrandProfileResponse = {
  ...unverified,
  siteDomain: "goldi.ua",
  siteVerifiedAt: "2026-11-24T10:00:00Z",
};

const idle: ImportStatus = {
  status: "IDLE",
  method: null,
  startedAt: null,
  finishedAt: null,
  lastSuccessAt: null,
  lastSyncedAt: null,
  nextAllowedAt: null,
  found: 0,
  created: 0,
  updated: 0,
  skipped: 0,
  hidden: 0,
  total: 0,
  imported: 0,
  skippedBy: { notClothing: 0, soldOut: 0, notUah: 0, noPhoto: 0, other: 0 },
  errorCode: null,
  verificationRequired: true,
  demoMode: false,
};

const noop = () => undefined;
const action = (error: ErrorCode | null = null, pending = false) => ({
  pending,
  error,
});

function render(overrides: Partial<SiteImportViewProps> = {}): string {
  const props: SiteImportViewProps = {
    profile: verified,
    status: idle,
    required: true,
    now: Date.parse("2026-11-25T16:00:00Z"),
    verify: { ...action(), onVerify: noop },
    start: { ...action(), onStart: noop },
    feed: { ...action(), saved: false, onSave: noop },
    ...overrides,
  };
  return renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <SiteImportView {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The text of an element with role="status" (React escapes quotes in the HTML). */
function statusRegion(html: string): string {
  const match = html.match(/<div[^>]*role="status"[^>]*>([\s\S]*?)<\/div>/);
  return match?.[1] ?? "";
}

const button = (text: string) =>
  new RegExp(
    `<button[^>]*>${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</button>`,
  );
const disabledButton = (text: string) =>
  new RegExp(
    `<button[^>]*disabled=""[^>]*>${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</button>`,
  );

describe("«Імпорт з сайту»: no website", () => {
  it("asks for the website in the profile", () => {
    const html = render({ profile: { ...unverified, websiteUrl: null } });
    expect(html).toMatch(
      /<a[^>]*href="\/brand\/profile"[^>]*>Додайте сайт бренду в профілі<\/a>/,
    );
    expect(html).not.toContain("Перевірити");
  });
});

describe("«Імпорт з сайту»: site not verified", () => {
  it("shows step 1 with the three ways and «Перевірити»", () => {
    const html = render({ profile: unverified });
    expect(html).toContain("Крок 1. Підтвердіть, що сайт ваш");
    expect(html).toContain("Мета-тег на головній сторінці");
    expect(html).toContain(
      `&lt;meta name=&quot;fulla-verification&quot; content=&quot;${TOKEN}&quot;&gt;`,
    );
    expect(html).toMatch(button("Скопіювати мета-тег"));
    expect(html).toMatch(button("Завантажити файл fulla-verification.txt"));
    expect(html).toContain("https://goldi.ua/fulla-verification.txt");
    expect(html).toContain("Автоматично через пошту");
    expect(html).toContain("info@goldi.ua");
    expect(html).toMatch(button("Перевірити"));
    // no import before the verification
    expect(html).not.toContain("Імпортувати товари");
  });

  it("disables «Перевірити» while the site is checked", () => {
    const html = render({
      profile: unverified,
      verify: { ...action(null, true), onVerify: noop },
    });
    expect(html).toMatch(disabledButton("Перевіряємо сайт…"));
  });

  it("shows a clear error when the check fails", () => {
    for (const code of [
      "SITE_VERIFICATION_FAILED",
      "SITE_UNREACHABLE",
      "TOO_MANY_REQUESTS",
    ] as const) {
      const html = render({
        profile: unverified,
        verify: { ...action(code), onVerify: noop },
      });
      expect(html).toMatch(
        new RegExp(`<p[^>]*role="alert"[^>]*>${messages[code]}</p>`),
      );
    }
  });
});

describe("«Імпорт з сайту»: site verified", () => {
  it("offers the import from the domain and the optional feed field", () => {
    const html = render();
    expect(html).toContain("Сайт goldi.ua підтверджено 24.11.2026");
    expect(html).toMatch(button("Імпортувати товари з goldi.ua"));
    expect(html).toContain("Посилання на товарний фід (необов&#x27;язково)");
    expect(html).toContain("Horoshop");
    expect(html).toContain("Prom");
    expect(html).toContain("Shopify");
    expect(html).toContain("оновлюються автоматично");
    // nothing synced yet: no «Оновлено: …»
    expect(html).not.toContain("Оновлено:");
    expect(statusRegion(html)).toBe("");
  });

  it("shows the saved feed URL and a server error on it", () => {
    const html = render({
      profile: { ...verified, feedUrl: "https://goldi.ua/feed.xml" },
      feed: { ...action("PROFILE_INVALID"), saved: false, onSave: noop },
    });
    expect(html).toContain('value="https://goldi.ua/feed.xml"');
    expect(html).toContain("Вкажіть посилання https:// на домені goldi.ua");
  });

  it("shows the progress while the import runs, without blocking the page", () => {
    const html = render({ status: { ...idle, status: "RUNNING" } });
    expect(html).toMatch(/role="status"[^>]*aria-live="polite"/);
    expect(statusRegion(html)).toContain("Імпорт триває");
    expect(html).toMatch(disabledButton("Імпортувати товари з goldi.ua"));
    // the rest of the card stays usable
    expect(html).not.toMatch(disabledButton("Зберегти посилання на фід"));
  });

  it("a feed import says how many products the feed has, how many are in FULLA and why the rest are not", () => {
    const html = render({
      status: {
        ...idle,
        status: "DONE",
        method: "FEED",
        created: 2950,
        updated: 0,
        total: 3000,
        imported: 2950,
        skippedBy: {
          notClothing: 30,
          soldOut: 12,
          notUah: 3,
          noPhoto: 4,
          other: 1,
        },
        lastSuccessAt: "2026-12-02T10:00:00Z",
      },
    });
    const region = statusRegion(html);
    expect(region).toContain("У фіді 3000 товарів, імпортовано 2950");
    expect(region).toContain("Не імпортовано:");
    for (const line of [
      "не одяг (сумки, взуття, прикраси…) — 30",
      "нові товари, яких немає в наявності — 12",
      "ціна не в гривнях — 3",
      "без фото за посиланням https:// — 4",
      "інше (немає назви, ціни чи посилання) — 1",
    ]) {
      expect(region).toContain(line);
    }
  });

  it("nothing skipped: no «Не імпортовано» list", () => {
    const html = render({
      status: {
        ...idle,
        status: "DONE",
        method: "FEED",
        total: 5,
        imported: 5,
        created: 5,
      },
    });
    expect(statusRegion(html)).toContain("У фіді 5 товарів, імпортовано 5");
    expect(statusRegion(html)).not.toContain("Не імпортовано");
  });

  it("an unsupported feed format is explained", () => {
    const html = render({
      status: {
        ...idle,
        status: "FAILED",
        method: "FEED",
        errorCode: "FEED_FORMAT_UNSUPPORTED",
      },
    });
    expect(statusRegion(html)).toContain("Формат вашого фіду не підтримується");
    // YML is supported now (ADR-0017, addendum (2)); only CSV and other files are not.
    expect(statusRegion(html)).toContain("Rozetka / Prom (YML)");
    expect(statusRegion(html)).toContain("CSV поки не підтримується");
  });

  it("a Rozetka / Prom YML import: «Формат: YML (Rozetka/Prom)» and the feed's report", () => {
    const html = render({
      status: {
        ...idle,
        status: "DONE",
        method: "YML",
        total: 120,
        imported: 95,
        created: 95,
        skippedBy: {
          notClothing: 20,
          soldOut: 3,
          notUah: 2,
          noPhoto: 0,
          other: 0,
        },
        lastSuccessAt: "2026-12-02T10:00:00Z",
      },
    });
    const region = statusRegion(html);
    expect(region).toContain("Формат: YML (Rozetka/Prom)");
    expect(region).toContain("У фіді 120 товарів, імпортовано 95");
    expect(region).toContain("не одяг (сумки, взуття, прикраси…) — 20");
    expect(region).toContain("ціна не в гривнях — 2");
  });

  it("«Де знайти посилання на фід?» names Rozetka / Prom YML from Horoshop, Prom and KeyCRM", () => {
    const hint = siteImportTexts.feedHint;
    expect(hint).toContain("Rozetka / Prom (YML)");
    for (const source of ["Horoshop", "Prom", "KeyCRM"]) {
      expect(hint).toContain(source);
    }
  });

  it("shows the report and «Переглянути чернетки» after the import", () => {
    const html = render({
      status: {
        ...idle,
        status: "DONE",
        method: "SHOPIFY",
        found: 32,
        created: 28,
        updated: 4,
        skipped: 3,
        hidden: 2,
        total: 35,
        imported: 32,
        skippedBy: {
          notClothing: 0,
          soldOut: 1,
          notUah: 0,
          noPhoto: 0,
          other: 2,
        },
        startedAt: "2026-11-25T15:50:00Z",
        finishedAt: "2026-11-25T15:55:00Z",
        lastSuccessAt: "2026-11-25T15:55:00Z",
        nextAllowedAt: "2026-11-25T16:00:00Z",
      },
    });
    const region = statusRegion(html);
    expect(region).toContain("На сайті знайдено 35 товарів, імпортовано 32");
    expect(region).toContain("Нових чернеток: 28, оновлено: 4");
    expect(region).toContain("Знято з публікації 2");
    expect(region).toMatch(
      /<a[^>]*href="\/brand\/products"[^>]*>Переглянути чернетки<\/a>/,
    );
    // after the first import the same button is «Оновити з сайту»
    expect(html).toContain("Оновлено: сьогодні о 17:55");
    expect(html).toMatch(button("Оновити з сайту"));
  });

  it("shows why the import failed", () => {
    const html = render({
      status: { ...idle, status: "FAILED", errorCode: "NO_PRODUCTS_FOUND" },
    });
    expect(statusRegion(html)).toContain("Імпорт не вдався");
    expect(statusRegion(html)).toContain(
      messages.NO_PRODUCTS_FOUND.slice(0, 30),
    );
  });

  it("during the 10-minute limit: the button is disabled, the time only in its title", () => {
    const html = render({
      status: {
        ...idle,
        status: "DONE",
        nextAllowedAt: "2026-11-25T16:10:00Z",
      },
      start: { ...action("IMPORT_TOO_FREQUENT"), onStart: noop },
    });
    expect(html).toContain(messages.IMPORT_TOO_FREQUENT);
    expect(html).not.toContain("Наступний імпорт");
    expect(html).toMatch(
      /<button[^>]*disabled=""[^>]*title="Оновити знову можна о 18:10"[^>]*>Імпортувати товари з goldi.ua<\/button>/,
    );
    // once the time has passed (the timer moves «now»), it is active again, without a title
    const later = render({
      status: {
        ...idle,
        status: "DONE",
        nextAllowedAt: "2026-11-25T16:10:00Z",
      },
      now: Date.parse("2026-11-25T16:11:00Z"),
    });
    expect(later).toMatch(button("Імпортувати товари з goldi.ua"));
    expect(later).not.toContain("Оновити знову можна");
  });

  it("disables the import button while it starts", () => {
    const html = render({ start: { ...action(null, true), onStart: noop } });
    expect(html).toMatch(disabledButton("Запускаємо імпорт…"));
  });
});

describe("«Імпорт з сайту»: demo mode (verificationRequired = false)", () => {
  const demo = {
    required: false,
    status: { ...idle, verificationRequired: false, demoMode: true },
  };

  it("shows no verification step, only the feed field and the import button", () => {
    const html = render({ ...demo, profile: unverified });
    expect(html).not.toContain("Підтвердіть, що сайт ваш");
    expect(html).not.toContain("Мета-тег");
    expect(html).not.toContain("fulla-verification");
    expect(html).not.toContain("Автоматично через пошту");
    expect(html).not.toMatch(button("Перевірити"));
    expect(html).toContain("Посилання на товарний фід (необов&#x27;язково)");
    expect(html).toMatch(button("Імпортувати товари з goldi.ua"));
  });

  it("has the grey demo note above the import", () => {
    const html = render({ ...demo, profile: unverified });
    const note = html.indexOf(
      "Демо-режим: товари імпортуються лише локально для розробки і не публікуються для покупців",
    );
    expect(note).toBeGreaterThan(-1);
    expect(note).toBeLessThan(html.indexOf("Посилання на товарний фід"));
    expect(note).toBeLessThan(html.indexOf("Імпортувати товари з goldi.ua"));
  });

  it("uses the website's domain, not a verified one", () => {
    const html = render({
      ...demo,
      profile: {
        ...unverified,
        websiteUrl: "https://www.shop-goldi.com.ua/uk",
      },
    });
    expect(html).toMatch(button("Імпортувати товари з shop-goldi.com.ua"));
    expect(html).not.toContain("підтверджено");
  });

  it("still asks for a website when there is none", () => {
    const html = render({
      ...demo,
      profile: { ...unverified, websiteUrl: null },
    });
    expect(html).toContain("Додайте сайт бренду в профілі");
    expect(html).not.toContain("Імпортувати товари");
  });

  it("outside demo mode there is no demo note", () => {
    expect(render({ profile: unverified })).not.toContain("Демо-режим");
    expect(render()).not.toContain("Демо-режим");
  });
});

describe("«Імпорт з сайту»: before the status is loaded", () => {
  it("shows neither the verification nor the import", () => {
    const html = render({ profile: unverified, required: null, status: null });
    expect(html).toContain("Завантаження…");
    expect(html).not.toContain("Крок 1");
    expect(html).not.toContain("Імпортувати товари");
  });
});
