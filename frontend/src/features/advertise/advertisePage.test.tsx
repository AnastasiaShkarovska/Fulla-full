import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AD_FORMATS } from "../../api/types";
import { routes } from "../../routes";
import { advertiseTexts as t } from "../../shared/messages";
import {
  advertiseRequestSchema,
  type AdvertiseRequestForm,
} from "../../shared/validation";
import { AdvertiseRequestCard } from "../admin/AdvertiseRequestsPage";
import { AdvertiseThanks } from "./AdvertiseForm";
import { AdvertisePage } from "./AdvertisePage";
import { sendAdvertiseRequest } from "./api";

// /advertise: «Реклама на FULLA», its request form and the administrator's card of a request.

const render = (node: Parameters<typeof renderToString>[0]) =>
  renderToString(<MemoryRouter>{node}</MemoryRouter>)
    .replace(/&#x27;/g, "'")
    .replace(/<!-- -->/g, "");

const VALID: AdvertiseRequestForm = {
  brandName: "Лілея",
  contactName: "Олена",
  email: "olena@example.com",
  phone: "",
  formats: ["FEED_BOOST"],
  message: "Весняна колекція",
  privacyAccepted: true,
};

describe("the page", () => {
  it("is a lazy route", async () => {
    const pages = routes[0]?.children?.[0]?.children ?? [];
    const route = pages.find((item) => item.path === "/advertise");
    const loaded = await (
      route!.lazy as () => Promise<{ Component: unknown }>
    )();
    expect(loaded.Component).toBe(AdvertisePage);
  });

  it("shows every section; «Залишити заявку» leads to the form", () => {
    const out = render(<AdvertisePage />);
    expect(out.match(/<h1/g)).toHaveLength(1);
    const h2 = [...out.matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map((m) => m[1]);
    expect(h2).toEqual([
      t.formatsTitle,
      t.audienceTitle,
      t.termsTitle,
      t.formTitle,
    ]);
    expect(out).toMatch(/<a href="#request"[^>]*>Залишити заявку<\/a>/);
    expect(out).toContain('id="request"');
  });

  it("5 formats, each with its price on request; the «Реклама» label is in the terms", () => {
    const out = render(<AdvertisePage />);
    const cards = out.slice(
      out.indexOf('id="formats"'),
      out.indexOf("audience"),
    );
    for (const format of AD_FORMATS) {
      expect(cards).toContain(t.formats[format].title);
      expect(cards).toContain(t.formats[format].text);
    }
    expect(cards.split(t.price)).toHaveLength(6);
    expect(out).toContain(t.terms[0].title);
    expect(out).toContain(t.terms[0].text);
  });
});

describe("the form", () => {
  it("has every field with a label; nothing is ticked in advance", () => {
    const out = render(<AdvertisePage />);
    for (const id of [
      "ad-brandName",
      "ad-contactName",
      "ad-email",
      "ad-phone",
      "ad-message",
      "ad-privacy",
    ]) {
      expect(out).toContain(`for="${id}"`);
      expect(out).toContain(`id="${id}"`);
    }
    expect(out.match(/type="checkbox"/g)).toHaveLength(6);
    expect(out).not.toMatch(/checked=""/);
    expect(out).toContain('href="/info/privacy"');
  });

  it("accepts a full form, with or without a phone", () => {
    expect(advertiseRequestSchema.safeParse(VALID).success).toBe(true);
    expect(
      advertiseRequestSchema.safeParse({ ...VALID, phone: "067 123 45 67" })
        .success,
    ).toBe(true);
  });

  it.each([
    ["brandName", "Л"],
    ["contactName", "  "],
    ["email", "olena@example"],
    ["phone", "12345"],
    ["formats", []],
    ["message", " \n "],
    ["message", "я".repeat(1001)],
    ["privacyAccepted", false],
  ])("refuses a wrong %s with a text under it", (field, value) => {
    const result = advertiseRequestSchema.safeParse({
      ...VALID,
      [field]: value,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues).toHaveLength(1);
    expect(result.error?.issues[0]?.path).toEqual([field]);
    expect(result.error?.issues[0]?.message).not.toBe("");
  });

  it("thanks and says when we write", () => {
    const out = render(<AdvertiseThanks />);
    expect(out).toContain('role="status"');
    expect(out).toContain("Дякуємо! Ми напишемо протягом 2 робочих днів");
  });
});

describe("sending", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("POSTs to /api/advertise-requests; an empty phone is left out", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response(null, { status: 204 })),
    );
    vi.stubGlobal("fetch", fetchMock);
    await sendAdvertiseRequest(VALID);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/advertise-requests");
    expect(init.method).toBe("POST");
    // toEqual treats undefined as missing.
    expect(JSON.parse(init.body as string)).toEqual({
      ...VALID,
      phone: undefined,
    });
  });
});

describe("«Заявки на рекламу» of the administrator", () => {
  it("shows the request; its message is plain text", () => {
    const out = render(
      <AdvertiseRequestCard
        request={{
          id: "1",
          brandName: "Лілея",
          contactName: "Олена",
          email: "olena@example.com",
          phone: "+380671234567",
          formats: ["HOME_BANNER", "INSTAGRAM"],
          message: "<b>Привіт</b>",
          createdAt: "2026-12-24T10:00:00Z",
        }}
      />,
    );
    expect(out).toContain("Лілея");
    expect(out).toContain('href="tel:+380671234567"');
    expect(out).toContain("olena@example.com</a>");
    expect(out).toContain(t.formats.INSTAGRAM.title);
    expect(out).toContain("&lt;b&gt;Привіт");
  });
});
