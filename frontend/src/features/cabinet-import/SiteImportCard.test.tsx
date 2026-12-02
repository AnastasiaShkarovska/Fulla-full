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
  feedNotModified: false,
  feedUnchangedSince: null,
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

/** The inner HTML of the <div role="status">, nested divs included (React escapes quotes). */
function statusRegion(html: string): string {
  const open = html.match(/<div[^>]*role="status"[^>]*>/);
  if (!open || open.index === undefined) return "";
  const from = open.index + open[0].length;
  const tags = /<div\b[^>]*>|<\/div>/g;
  tags.lastIndex = from;
  let depth = 1;
  for (let tag = tags.exec(html); tag !== null; tag = tags.exec(html)) {
    depth += tag[0] === "</div>" ? -1 : 1;
    if (depth === 0) return html.slice(from, tag.index);
  }
  return "";
}

/** A folded block by its summary text: whether it is rendered open. */
function disclosure(html: string, summary: string): "open" | "closed" | null {
  const match = html.match(
    new RegExp(
      `<details([^>]*)><summary[^>]*><span>${summary.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</span>`,
    ),
  );
  if (!match) return null;
  return match[1]!.includes('open=""') ? "open" : "closed";
}

/** A number tile of the last import: «Знайдено» + its value. */
const stat = (label: string, value: number) =>
  new RegExp(`<dt[^>]*>${label}</dt><dd[^>]*>${value}</dd>`);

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
    // a verified site: the feed may also be a platform's export (ADR-0017, addendum (4))
    expect(html).toContain(
      "Посилання на домені вашого сайту або експорт платформи, наприклад Prom",
    );
    expect(html).not.toContain("можна додати після підтвердження");
    // nothing synced yet: no «Оновлено …», no numbers, no «Переглянути чернетки»
    expect(html).not.toContain("Оновлено");
    expect(html).not.toContain("<dl");
    expect(html).not.toContain("Переглянути чернетки");
    expect(statusRegion(html)).toBe("");
    // the long line about the automatic updates is not in the card any more
    expect(html).not.toContain("оновлюються автоматично");
  });

  it("shows the saved feed URL and a server error on it", () => {
    const html = render({
      profile: { ...verified, feedUrl: "https://goldi.ua/feed.xml" },
      feed: { ...action("PROFILE_INVALID"), saved: false, onSave: noop },
    });
    expect(html).toContain('value="https://goldi.ua/feed.xml"');
    // a verified site may use any https host, so the server's refusal is about https://
    expect(html).toContain("Вкажіть посилання, що починається з https://");
  });

  it("shows the progress while the import runs, without blocking the page", () => {
    const html = render({ status: { ...idle, status: "RUNNING" } });
    expect(html).toMatch(/role="status"[^>]*aria-live="polite"/);
    expect(statusRegion(html)).toContain("Імпорт триває");
    expect(html).toMatch(disabledButton("Імпортувати товари з goldi.ua"));
    // the rest of the card stays usable
    expect(html).not.toMatch(disabledButton("Зберегти"));
    expect(html).toMatch(button("Зберегти"));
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
    expect(region).toMatch(stat("Знайдено", 3000));
    expect(region).toMatch(stat("Імпортовано", 2950));
    expect(region).toMatch(stat("Пропущено", 50));
    expect(region).toContain("Формат: Google Merchant / Facebook (XML)");
    // the reasons: a folded block under the buttons, closed at first
    expect(disclosure(html, "Чому 50 товарів не імпортовано?")).toBe("closed");
    expect(html.indexOf("Чому 50 товарів")).toBeGreaterThan(
      html.indexOf("Переглянути чернетки"),
    );
    for (const line of [
      "не одяг (сумки, взуття, прикраси…) — 30",
      "нові товари, яких немає в наявності — 12",
      "ціна не в гривнях — 3",
      "без фото за посиланням https:// — 4",
      "інше (немає назви, ціни чи посилання) — 1",
    ]) {
      expect(html).toContain(line);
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
    expect(statusRegion(html)).toMatch(stat("Пропущено", 0));
    expect(html).not.toContain("не імпортовано?");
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
    expect(region).toContain(
      "Оновлено 02.12.2026 о 12:00 · Формат: YML (Rozetka/Prom)",
    );
    expect(region).toMatch(stat("Знайдено", 120));
    expect(region).toMatch(stat("Імпортовано", 95));
    expect(region).toMatch(stat("Пропущено", 25));
    expect(html).toContain("Чому 25 товарів не імпортовано?");
    expect(html).toContain("не одяг (сумки, взуття, прикраси…) — 20");
    expect(html).toContain("ціна не в гривнях — 2");
  });

  it("«Де взяти посилання на фід?»: a folded list of the sources and one line of formats", () => {
    expect(siteImportTexts.feedSources).toEqual([
      "Horoshop — Маркетинг → Експорт",
      "Prom — Налаштування → Експорт товарів",
      "KeyCRM та інші CRM — експорт для Rozetka/Prom (YML)",
      "Shopify — нічого не потрібно, каталог знайдемо самі",
    ]);
    const html = render();
    expect(disclosure(html, "Де взяти посилання на фід?")).toBe("closed");
    expect(html).toContain("<li>Horoshop — Маркетинг → Експорт</li>");
    expect(html).toContain(
      "Підтримувані формати: Google Merchant / Facebook (XML), YML (Rozetka/Prom), Shopify-каталог.",
    );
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
    expect(region).toMatch(stat("Знайдено", 35));
    expect(region).toMatch(stat("Імпортовано", 32));
    expect(region).toMatch(stat("Пропущено", 3));
    expect(region).toContain("+28 нових чернеток, 4 оновлено");
    expect(region).toContain("Знято з публікації 2");
    expect(region).toContain(
      "Оновлено сьогодні о 17:55 · Формат: Shopify-каталог",
    );
    // the long line about the updates is the hint of the «i» (a keyboard-focusable button)
    expect(region).toMatch(
      /<button[^>]*aria-label="Як оновлюються товари"[^>]*aria-describedby="([^"]+)"/,
    );
    expect(region).toMatch(
      /<span[^>]*role="tooltip"[^>]*>Ціни, розміри й наявність оновлюються автоматично/,
    );
    // after the first import: «Оновити з сайту» (gold) and «Переглянути чернетки» in one row
    expect(html).toMatch(
      /<div class="[^"]*actions[^"]*"><button[^>]*>Оновити з сайту<\/button><a[^>]*href="\/brand\/products"[^>]*>Переглянути чернетки<\/a><\/div>/,
    );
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

  it("has a small «Демо» badge by the title instead of the grey note", () => {
    const html = render({ ...demo, profile: unverified });
    expect(html).toMatch(
      /<\/h2><span[^>]*title="Товари імпортуються лише локально і не публікуються для покупців"[^>]*>Демо/,
    );
    expect(html).not.toContain("Демо-режим");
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
    expect(render({ profile: unverified })).not.toContain(">Демо<");
    expect(render()).not.toContain(">Демо<");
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

describe("«Імпорт з сайту»: the new layout", () => {
  const done: ImportStatus = {
    ...idle,
    status: "DONE",
    method: "SHOPIFY",
    total: 117,
    imported: 50,
    created: 0,
    updated: 0,
    skippedBy: { notClothing: 60, soldOut: 7, notUah: 0, noPhoto: 0, other: 0 },
    lastSuccessAt: "2026-11-25T11:16:00Z",
  };

  it("the header: the title and one short line", () => {
    const html = render();
    expect(html).toMatch(/<h2[^>]*>Імпорт з сайту<\/h2>/);
    expect(html).toContain(
      "Товари з вашого сайту з&#x27;являються як чернетки — ви вирішуєте, що публікувати.",
    );
  });

  it("no new or changed cards: no «нові чернетки / оновлено» line", () => {
    const html = render({ status: done });
    expect(statusRegion(html)).not.toContain("+");
    expect(statusRegion(html)).not.toContain(" оновлено");
    expect(siteImportTexts.changes(3, 5)).toBe("+3 нові чернетки, 5 оновлено");
    expect(siteImportTexts.changes(1, 0)).toBe("+1 нова чернетка");
    expect(siteImportTexts.changes(0, 2)).toBe("2 оновлено");
  });

  it("the reasons block is hidden when nothing was skipped", () => {
    const html = render({
      status: {
        ...done,
        total: 50,
        imported: 50,
        skippedBy: {
          notClothing: 0,
          soldOut: 0,
          notUah: 0,
          noPhoto: 0,
          other: 0,
        },
      },
    });
    expect(statusRegion(html)).toMatch(stat("Пропущено", 0));
    expect(html).not.toContain("Чому");
    expect(html).not.toContain("не імпортовано");
  });

  it("the reasons block: «Чому 67 товарів не імпортовано?», closed", () => {
    const html = render({ status: done });
    expect(disclosure(html, "Чому 67 товарів не імпортовано?")).toBe("closed");
  });

  it("«Налаштування фіду» is open when no format was found and no feed is saved", () => {
    expect(disclosure(render(), "Налаштування фіду")).toBe("open");
    expect(
      disclosure(
        render({
          status: {
            ...idle,
            status: "FAILED",
            errorCode: "NO_PRODUCTS_FOUND",
          },
        }),
        "Налаштування фіду",
      ),
    ).toBe("open");
  });

  it("«Налаштування фіду» is closed once a format was found or a feed is saved", () => {
    expect(disclosure(render({ status: done }), "Налаштування фіду")).toBe(
      "closed",
    );
    expect(
      disclosure(
        render({
          profile: { ...verified, feedUrl: "https://goldi.ua/feed.xml" },
        }),
        "Налаштування фіду",
      ),
    ).toBe("closed");
  });
});

describe("«Імпорт з сайту»: a feed on another host and an unchanged feed (ADR-0017, addendum (4))", () => {
  it("without a verified site it explains why a foreign feed is not accepted yet", () => {
    const html = render({
      required: false,
      status: { ...idle, verificationRequired: false, demoMode: true },
      profile: unverified,
    });
    expect(html).toContain("Посилання має бути на домені вашого сайту");
    expect(html).toContain(
      "Посилання з іншого домену (наприклад, експорт Prom) можна додати після підтвердження, що сайт ваш",
    );
  });

  it("a verified site keeps a saved Prom export in the field", () => {
    const prom =
      "https://my.prom.ua/cabinet/export_products/xml/1234567?hash_tag=abc&amp;languages=uk";
    const html = render({
      profile: {
        ...verified,
        feedUrl:
          "https://my.prom.ua/cabinet/export_products/xml/1234567?hash_tag=abc&languages=uk",
      },
    });
    expect(html).toContain(`value="${prom}"`);
    expect(html).not.toContain('role="alert"');
  });

  it("304: «Фід не змінювався з …», the old report stays, no «нові чернетки»", () => {
    const html = render({
      status: {
        ...idle,
        status: "DONE",
        method: "YML",
        total: 12,
        imported: 10,
        created: 4,
        updated: 2,
        hidden: 1,
        lastSuccessAt: "2026-11-25T15:55:00Z",
        feedNotModified: true,
        feedUnchangedSince: "2026-11-24T10:00:00Z",
      },
    });
    const region = statusRegion(html);
    expect(region).toContain("Фід не змінювався з 24.11.2026, 12:00");
    expect(region).toMatch(stat("Імпортовано", 10));
    expect(region).not.toContain("нових чернеток");
    expect(region).not.toContain("Знято з публікації");
  });

  it("a fresh import shows no «не змінювався» line", () => {
    const html = render({
      status: {
        ...idle,
        status: "DONE",
        method: "YML",
        total: 1,
        imported: 1,
        created: 1,
        lastSuccessAt: "2026-11-25T15:55:00Z",
      },
    });
    expect(html).not.toContain("не змінювався");
  });
});
