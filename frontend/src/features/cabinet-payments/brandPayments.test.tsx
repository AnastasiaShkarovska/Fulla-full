import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { BrandStats, PaymentSettings } from "../../api/types";
import { brandStatsTexts, paymentSettingsTexts } from "../../shared/messages";
import { TermsView } from "../checkout/TermsPage";
import { PlusPageView } from "../plus/PlusPage";
import { StatusCard } from "./BrandPaymentsPage";
import { BrandStatsView } from "./BrandStatsPage";
import {
  canVerify,
  formOf,
  requestOf,
  statusTone,
  totals,
} from "./paymentSettings";

const verified: PaymentSettings = {
  provider: "LIQPAY",
  publicKey: "sandbox_i12345678",
  privateKeyMask: "••••v9fw",
  sandbox: true,
  codEnabled: false,
  status: "VERIFIED",
  verifiedAt: "2026-12-15T10:00:00Z",
  cardPayments: true,
};

// ADR-0033: «Оплата» of the brand cabinet.
describe("the payment settings form", () => {
  it("never starts with the private key and trims what is pasted", () => {
    expect(formOf(verified)).toEqual({
      publicKey: "sandbox_i12345678",
      privateKey: "",
      sandbox: true,
      codEnabled: false,
    });
    expect(
      requestOf({
        publicKey: "  sandbox_i1 ",
        privateKey: " key ",
        sandbox: false,
        codEnabled: true,
      }),
    ).toEqual({
      publicKey: "sandbox_i1",
      privateKey: "key",
      sandbox: false,
      codEnabled: true,
    });
    expect(formOf(undefined).sandbox).toBe(true);
  });

  it("checks keys only once they are saved", () => {
    expect(canVerify(verified)).toBe(true);
    expect(
      canVerify({ ...verified, status: "NOT_CONFIGURED", publicKey: null }),
    ).toBe(false);
    expect(canVerify(undefined)).toBe(false);
  });

  it("colours the status", () => {
    expect(statusTone("VERIFIED")).toBe("ok");
    expect(statusTone("NOT_VERIFIED")).toBe("warn");
    expect(statusTone("ERROR")).toBe("error");
    expect(statusTone("NOT_CONFIGURED")).toBe("none");
  });

  it("says when buyers can't pay the brand at all", () => {
    const none = renderToStaticMarkup(
      <StatusCard
        settings={{
          ...verified,
          status: "NOT_CONFIGURED",
          publicKey: null,
          privateKeyMask: null,
          cardPayments: false,
        }}
      />,
    );
    expect(none).toContain(paymentSettingsTexts.status.NOT_CONFIGURED);
    expect(none).toContain(paymentSettingsTexts.notReady);
    const ok = renderToStaticMarkup(<StatusCard settings={verified} />);
    expect(ok).toContain(paymentSettingsTexts.status.VERIFIED);
    expect(ok).not.toContain(paymentSettingsTexts.notReady);
    expect(ok).not.toContain("v9fw"); // the mask belongs to the form, never more
  });
});

describe("«Статистика»", () => {
  const stats: BrandStats = {
    months: [
      {
        month: "2026-12",
        orders: 3,
        paid: 2,
        delivered: 1,
        paidUah: 4800,
        clicks: 40,
        likes: 12,
      },
      {
        month: "2026-11",
        orders: 1,
        paid: 1,
        delivered: 1,
        paidUah: 2400,
        clicks: 10,
        likes: 3,
      },
    ],
    commission: { enabled: false, ratePercent: 0, chargedUah: 0 },
  };

  it("adds up the months", () => {
    expect(totals(stats.months)).toEqual({
      orders: 4,
      paid: 3,
      delivered: 2,
      paidUah: 7200,
      clicks: 50,
      likes: 15,
    });
  });

  it("shows the months and that FULLA charges nothing", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <BrandStatsView stats={stats} />
      </MemoryRouter>,
    );
    expect(html).toContain(brandStatsTexts.commissionFree);
    expect(html).toContain("7200 грн");
    expect(html.match(/<tr>/g)).toHaveLength(4); // head, two months, total
  });

  it("without data says so", () => {
    const html = renderToStaticMarkup(
      <BrandStatsView stats={{ ...stats, months: [] }} />,
    );
    expect(html).toContain(brandStatsTexts.empty);
  });
});

describe("/terms for brands", () => {
  it("is free until the announced date, with 30 days' notice", () => {
    const html = renderToStaticMarkup(<TermsView freeUntil="31.03.2027" />);
    expect(html).toContain("безкоштовні до 31.03.2027");
    expect(html).toContain("щонайменше за 30 днів");
    expect(renderToStaticMarkup(<TermsView freeUntil={null} />)).toContain(
      "зараз безкоштовні",
    );
  });
});

// ADR-0033: FULLA+ −5% is FULLA's money, shown only while its own discounts are on.
describe("FULLA+ page", () => {
  const props = {
    loading: false,
    isLoggedIn: true,
    status: null,
    busy: false,
    subscribing: false,
    canceling: false,
    error: null,
    onSubscribe: () => {},
    onCancel: () => {},
  };

  it("hides «−5% на всі замовлення» without FULLA's own discounts", () => {
    const off = renderToStaticMarkup(
      <MemoryRouter>
        <PlusPageView {...props} />
      </MemoryRouter>,
    );
    expect(off).not.toContain("data-plus-discount");
    const on = renderToStaticMarkup(
      <MemoryRouter>
        <PlusPageView {...props} platformDiscounts />
      </MemoryRouter>,
    );
    expect(on).toContain("data-plus-discount");
  });
});
