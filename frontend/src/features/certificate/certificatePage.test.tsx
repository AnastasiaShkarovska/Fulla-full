import { renderToString } from "react-dom/server";
import { MemoryRouter, type RouteObject } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BrandSummary } from "../../api/types";
import { routes } from "../../routes";
import * as en from "../../shared/messages.en";
import * as uk from "../../shared/messages.uk";
import { certificateTexts as t } from "../../shared/messages";
import {
  SideMenuView,
  type SideMenuViewProps,
} from "../../shared/SideMenu/SideMenu";
import {
  CERTIFICATE_AMOUNTS_UAH,
  DEFAULT_CERTIFICATE_AMOUNT,
  EMPTY_CERTIFICATE_FORM,
  GREETING_MAX,
  amountAfterKey,
  brandsWithProducts,
  certificateErrors,
  type CertificateAmount,
  type CertificateForm,
} from "./certificate";
import {
  CertificateConfirmView,
  CertificatePage,
  CertificatePageView,
  buyCertificate,
  type CertificatePageViewProps,
} from "./CertificatePage";
import { CERTIFICATE_PATH } from "./certificatePath";

// «Сертифікат FULLA» (/certificate): a demo showcase, nothing is paid or sent.

const NBSP = "\u00a0";

/** A text as renderToString writes it (the apostrophe as &#x27;). */
const escaped = (text: string) => text.replace(/'/g, "&#x27;");

function page(props: Partial<CertificatePageViewProps> = {}): string {
  return renderToString(
    <CertificatePageView
      brandCount={12}
      amount={DEFAULT_CERTIFICATE_AMOUNT}
      form={EMPTY_CERTIFICATE_FORM}
      errors={{}}
      onAmount={() => {}}
      onChange={() => {}}
      onBuy={() => {}}
      {...props}
    />,
  );
}

const form = (patch: Partial<CertificateForm> = {}): CertificateForm => ({
  ...EMPTY_CERTIFICATE_FORM,
  ...patch,
});

describe("the menu and the route", () => {
  const menu: SideMenuViewProps = {
    id: "m",
    onClose: () => {},
    onCatalog: () => {},
    buyerName: null,
    plusActive: false,
    favoritesCount: 0,
    cartCount: 0,
  };

  it("«Сертифікат FULLA» of the side menu leads to /certificate", () => {
    const html = renderToString(
      <MemoryRouter>
        <SideMenuView {...menu} />
      </MemoryRouter>,
    );
    expect(CERTIFICATE_PATH).toBe("/certificate");
    expect(html).toMatch(
      /<a[^>]*href="\/certificate"[^>]*>[\s\S]*?Сертифікат FULLA<\/span>/,
    );
  });

  it("/certificate is a lazy route that loads the page", async () => {
    const all = (list: RouteObject[]): RouteObject[] =>
      list.flatMap((route) => [route, ...all(route.children ?? [])]);
    const route = all(routes).find((item) => item.path === "/certificate");
    expect(route?.element).toBeUndefined();
    expect(typeof route?.lazy).toBe("function");
    const loaded = await (route!.lazy as () => Promise<RouteObject>)();
    expect(loaded.Component).toBe(CertificatePage);
  });
});

describe("the amounts", () => {
  it("7 amounts, 5 000 chosen by default", () => {
    expect(CERTIFICATE_AMOUNTS_UAH).toEqual([
      1000, 2000, 3500, 5000, 10000, 15000, 20000,
    ]);
    expect(DEFAULT_CERTIFICATE_AMOUNT).toBe(5000);
    const html = page();
    expect(html.match(/role="radio"/g)).toHaveLength(7);
    expect(html).toMatch(/role="radiogroup"/);
    // Only the chosen pill is checked and reachable by Tab (a roving tabindex).
    expect(html.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(html).toMatch(
      new RegExp(`aria-checked="true" tabindex="0" data-amount="5000"`),
    );
    expect(html.match(/tabindex="-1"/g)).toHaveLength(6);
  });

  it("sums with a space between thousands: «5 000 ₴», «1 000 ₴», «20 000 ₴»", () => {
    expect(uk.certificateTexts.amount(5000)).toBe(`5${NBSP}000${NBSP}₴`);
    expect(uk.certificateTexts.amount(1000)).toBe(`1${NBSP}000${NBSP}₴`);
    expect(uk.certificateTexts.amount(20000)).toBe(`20${NBSP}000${NBSP}₴`);
    expect(en.certificateTexts.amount(3500)).toBe(`3,500${NBSP}₴`);
  });

  it("a chosen amount shows on the certificate and on the button", () => {
    for (const amount of [1000, 3500, 20000] as CertificateAmount[]) {
      const html = page({ amount });
      const sum = t.amount(amount);
      expect(html).toContain(`data-card-sum="">${sum}</span>`);
      expect(html).toContain(`aria-label="${t.cardLabel(amount)}"`);
      expect(html).toMatch(
        new RegExp(
          `data-buy="">${t.buy(amount).replace(/[·]/g, "·")}</button>`,
        ),
      );
      expect(html).toMatch(
        new RegExp(`aria-checked="true" tabindex="0" data-amount="${amount}"`),
      );
    }
  });

  it("the keyboard of the radiogroup: arrows round, Home, End; other keys untouched", () => {
    expect(amountAfterKey(5000, "ArrowRight")).toBe(10000);
    expect(amountAfterKey(5000, "ArrowDown")).toBe(10000);
    expect(amountAfterKey(5000, "ArrowLeft")).toBe(3500);
    expect(amountAfterKey(5000, "ArrowUp")).toBe(3500);
    expect(amountAfterKey(20000, "ArrowRight")).toBe(1000);
    expect(amountAfterKey(1000, "ArrowLeft")).toBe(20000);
    expect(amountAfterKey(10000, "Home")).toBe(1000);
    expect(amountAfterKey(1000, "End")).toBe(20000);
    expect(amountAfterKey(5000, "Tab")).toBeNull();
    expect(amountAfterKey(5000, "a")).toBeNull();
  });
});

describe("the form", () => {
  it("the recipient's email is required and checked", () => {
    expect(certificateErrors(form()).email).toBe("EMAIL_REQUIRED");
    expect(certificateErrors(form({ email: "   " })).email).toBe(
      "EMAIL_REQUIRED",
    );
    expect(certificateErrors(form({ email: "anna" })).email).toBe(
      "EMAIL_FORMAT",
    );
    expect(certificateErrors(form({ email: "anna@mail" })).email).toBe(
      "EMAIL_FORMAT",
    );
    expect(certificateErrors(form({ email: "an na@mail.ua" })).email).toBe(
      "EMAIL_FORMAT",
    );
    expect(certificateErrors(form({ email: "anna@mail.ua" }))).toEqual({});
    // «Кому», «Від кого» and the greeting are optional.
    expect(
      certificateErrors(form({ email: "anna@mail.ua", to: "", from: "" })),
    ).toEqual({});
  });

  it("the greeting is up to 300 characters, with a counter", () => {
    const ok = form({ email: "a@b.ua", greeting: "я".repeat(GREETING_MAX) });
    expect(certificateErrors(ok)).toEqual({});
    const long = form({
      email: "a@b.ua",
      greeting: "я".repeat(GREETING_MAX + 1),
    });
    expect(certificateErrors(long).greeting).toBe("GREETING_TOO_LONG");
    const html = page({ form: form({ greeting: "Вітаю!" }) });
    expect(html).toContain(`data-greeting-count="">6 / 300</span>`);
    expect(html).toMatch(/<textarea[^>]*maxLength="300"/i);
  });

  it("errors show under their fields, the field marked invalid", () => {
    const html = page({ errors: { email: "EMAIL_FORMAT" } });
    const email = html.match(/<input[^>]*name="email"[^>]*>/)?.[0] ?? "";
    expect(email).toContain('aria-invalid="true"');
    expect(html).toMatch(/role="alert"[^>]*>Перевір формат email<\/p>/);
    expect(page()).not.toContain('role="alert"');
  });

  it("the demo note under the button", () => {
    expect(page()).toContain(escaped(t.demoSmall));
  });
});

describe("«Купити» in the demo", () => {
  afterEach(() => vi.restoreAllMocks());

  it("opens the demo confirmation only with a valid form, and makes no request", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const sendBeacon = vi.fn();
    vi.stubGlobal("navigator", { sendBeacon });
    try {
      expect(buyCertificate(form()).ok).toBe(false);
      const good = form({
        to: "Оля",
        email: "olia@mail.ua",
        greeting: "З днем народження!",
      });
      expect(buyCertificate(good)).toEqual({ ok: true, errors: {} });

      const html = renderToString(
        <CertificateConfirmView
          open
          amount={10000}
          form={good}
          onClose={() => {}}
        />,
      );
      expect(html).toContain('data-certificate-confirm=""');
      expect(html).toContain(`data-card-sum="">${t.amount(10000)}</span>`);
      expect(html).toContain("Оля · olia@mail.ua");
      expect(html).toContain("З днем народження!");
      expect(html).toContain(t.confirmDemo);
      expect(html).toMatch(/<button[^>]*>Зрозуміло<\/button>/);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(sendBeacon).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("closed: the dialog is empty", () => {
    const html = renderToString(
      <CertificateConfirmView
        open={false}
        amount={5000}
        form={form({ email: "a@b.ua" })}
        onClose={() => {}}
      />,
    );
    expect(html).not.toContain("data-certificate-confirm");
  });
});

describe("«N українських брендів»", () => {
  const brand = (productCount: number): BrandSummary => ({
    key: `b${productCount}-${Math.random()}`,
    name: "B",
    logoUrl: null,
    productCount,
  });

  it("counts the brands with published cards only", () => {
    expect(brandsWithProducts([brand(3), brand(0), brand(12)])).toBe(2);
  });

  it("the right word form", () => {
    const s = uk.certificateTexts.subtitle;
    expect(s(1)).toBe(
      "Подаруй вибір: 1 український бренд в одному сертифікаті",
    );
    expect(s(3)).toContain("3 українські бренди");
    expect(s(5)).toContain("5 українських брендів");
    expect(s(11)).toContain("11 українських брендів");
    expect(s(21)).toContain("21 український бренд ");
    expect(s(24)).toContain("24 українські бренди");
    expect(en.certificateTexts.subtitle(1)).toContain("1 Ukrainian brand ");
    expect(en.certificateTexts.subtitle(8)).toContain("8 Ukrainian brands");
  });

  it("no number while the brands are unknown", () => {
    expect(page({ brandCount: null })).toContain(t.subtitleNoCount);
    expect(page({ brandCount: 8 })).toContain(t.subtitle(8));
  });
});
