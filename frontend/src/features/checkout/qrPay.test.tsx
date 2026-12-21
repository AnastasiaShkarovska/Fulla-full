import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OrderDetails, PaymentStatus } from "../../api/types";
import { checkoutTexts as t } from "../../shared/messages";
import { getCheckoutOrder } from "./api";
import { qrPath } from "./QrCode";
import { QrPayDialogView } from "./QrPayDialog";
import {
  formatTimer,
  handoffRedirect,
  isLocalBase,
  otherMethodPath,
  pollPayment,
  publicBase,
  qrPayPath,
  qrPayState,
  qrTarget,
  QR_POLL_MS,
  QR_TIMEOUT_MS,
} from "./qrPay";

// «QR-кодом через застосунок банку»: the card payment's page in a QR code, the window waits.

vi.mock("./api", async (actual) => ({
  ...(await actual<typeof import("./api")>()),
  getCheckoutOrder: vi.fn(),
}));

const fake = {
  url: "/checkout/pay/fake?payment=pay-1&order=FUL-2026-000042&part=bo-1&amount=2400&label=Lileya",
  method: "GET" as const,
  fields: {},
};
const liqpay = {
  url: "https://www.liqpay.ua/api/3/checkout",
  method: "POST" as const,
  fields: { data: "eyJhbW91bnQiOjI0MDB9", signature: "c2lnbg==" },
};

function order(paymentStatus: PaymentStatus): OrderDetails {
  return { paymentStatus } as OrderDetails;
}

function view(overrides: Partial<Parameters<typeof QrPayDialogView>[0]> = {}) {
  return renderToString(
    <QrPayDialogView
      orderNumber="FUL-2026-000042"
      amountUah={2400}
      target={qrTarget(fake, "https://fulla.example")}
      local={false}
      remainingMs={QR_TIMEOUT_MS}
      error={null}
      renewing={false}
      onRenew={() => {}}
      onOpenHere={() => {}}
      onOtherMethod={() => {}}
      titleId="qr-title"
      {...overrides}
    />,
  );
}

afterEach(() => {
  vi.useRealTimers();
  vi.mocked(getCheckoutOrder).mockReset();
});

describe("the QR code's address", () => {
  it("is the fake payment page under FULLA_PUBLIC_BASE_URL", () => {
    expect(qrTarget(fake, "https://fulla.example")).toBe(
      `https://fulla.example${fake.url}`,
    );
  });

  it("posts a LiqPay form through FULLA's handoff page, and only to LiqPay", () => {
    const target = new URL(qrTarget(liqpay, "https://fulla.example"));
    expect(target.origin + target.pathname).toBe(
      "https://fulla.example/checkout/pay/go",
    );
    expect(handoffRedirect(target.searchParams)).toEqual(liqpay);
    const evil = new URLSearchParams(target.searchParams);
    evil.set("to", "https://evil.example/api/3/checkout");
    expect(handoffRedirect(evil)).toBeNull();
    evil.set("to", "javascript:alert(1)");
    expect(handoffRedirect(evil)).toBeNull();
  });

  it("takes the configured address without a trailing slash, else this page's origin", () => {
    expect(publicBase("https://fulla.example/", "http://localhost:5173")).toBe(
      "https://fulla.example",
    );
    expect(publicBase(undefined, "http://192.168.0.5:5173")).toBe(
      "http://192.168.0.5:5173",
    );
    expect(isLocalBase("http://localhost:5173")).toBe(true);
    expect(isLocalBase("http://127.0.0.1:8080")).toBe(true);
    expect(isLocalBase("https://fulla.example")).toBe(false);
  });

  it("is drawn as a real QR code (dark squares in a quiet zone)", () => {
    const { size, d } = qrPath("https://fulla.example/checkout/pay/fake");
    expect(size).toBeGreaterThanOrEqual(25);
    expect(d).toMatch(/^M\d+ \d+h1v1h-1z/);
  });
});

describe("the QR window", () => {
  it("shows the QR code of the address, the amount and 10:00", () => {
    const html = view();
    expect(html).toContain(t.qrTitle);
    expect(html).toContain(`aria-label="${t.qrLabel("2400 грн")}"`);
    expect(html).toContain(
      `data-qr-text="https://fulla.example/checkout/pay/fake?payment=pay-1&amp;order=FUL-2026-000042`,
    );
    expect(html).toMatch(/data-qr-amount="">2400 грн</);
    expect(html).toContain(t.qrWaiting);
    expect(html).toContain(">10:00<");
    expect(html).toContain(t.qrOpenHere);
    expect(html).toContain(t.qrOtherMethod);
    expect(html).not.toContain(t.qrLocalHint);
  });

  it("asks for a public address while it is localhost", () => {
    expect(view({ local: true })).toContain("FULLA_PUBLIC_BASE_URL");
  });

  it("after 10 minutes: «Час вийшов» and «Показати новий QR», no more waiting", () => {
    const html = view({ remainingMs: 0 });
    expect(html).toContain(t.qrExpired);
    expect(html).toContain(t.qrNew);
    expect(html).not.toContain(t.qrWaiting);
    expect(html).toContain(t.qrOtherMethod);
    expect(formatTimer(QR_TIMEOUT_MS - 1)).toBe("10:00");
    expect(formatTimer(61_000)).toBe("01:01");
    expect(formatTimer(-5)).toBe("00:00");
  });

  it("«Інший спосіб оплати» goes to the order's payment page: the order stays", () => {
    expect(otherMethodPath("FUL-2026-000042")).toBe(
      "/checkout/pay?order=FUL-2026-000042",
    );
  });
});

describe("waiting for the payment", () => {
  it("paid → «Дякуємо», failed → «Оплата не пройшла», else waits", () => {
    expect(qrPayPath(qrPayState(order("PAID")), "FUL-1")).toBe(
      "/checkout/success?order=FUL-1",
    );
    expect(qrPayPath(qrPayState(order("FAILED")), "FUL-1")).toBe(
      "/checkout/failed?order=FUL-1",
    );
    expect(qrPayPath(qrPayState(order("PENDING")), "FUL-1")).toBeNull();
    expect(qrPayPath(qrPayState(undefined), "FUL-1")).toBeNull();
  });

  it("asks the order every ~3 s until it is paid, then goes to «Дякуємо»", async () => {
    vi.useFakeTimers();
    vi.mocked(getCheckoutOrder)
      .mockResolvedValueOnce(order("PENDING"))
      .mockRejectedValueOnce(new Error("offline")) // asked again, not given up
      .mockResolvedValue(order("PAID"));
    const decided: string[] = [];
    pollPayment({
      fetchOrder: () => getCheckoutOrder("FUL-2026-000042"),
      deadline: Date.now() + QR_TIMEOUT_MS,
      onDecided: (state) => decided.push(qrPayPath(state, "FUL-2026-000042")!),
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(getCheckoutOrder).toHaveBeenCalledTimes(1);
    expect(decided).toEqual([]);
    await vi.advanceTimersByTimeAsync(QR_POLL_MS);
    expect(getCheckoutOrder).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(QR_POLL_MS);
    expect(getCheckoutOrder).toHaveBeenCalledTimes(3);
    expect(decided).toEqual(["/checkout/success?order=FUL-2026-000042"]);
    await vi.advanceTimersByTimeAsync(QR_POLL_MS * 3);
    expect(getCheckoutOrder).toHaveBeenCalledTimes(3);
  });

  it("stops asking after the 10 minutes and when the window closes", async () => {
    vi.useFakeTimers();
    vi.mocked(getCheckoutOrder).mockResolvedValue(order("PENDING"));
    pollPayment({
      fetchOrder: () => getCheckoutOrder("FUL-1"),
      deadline: Date.now() + QR_POLL_MS * 2,
      onDecided: () => {},
    });
    await vi.advanceTimersByTimeAsync(QR_POLL_MS * 10);
    expect(getCheckoutOrder).toHaveBeenCalledTimes(3);

    vi.mocked(getCheckoutOrder).mockClear();
    const polling = pollPayment({
      fetchOrder: () => getCheckoutOrder("FUL-1"),
      deadline: Date.now() + QR_TIMEOUT_MS,
      onDecided: () => {},
    });
    await vi.advanceTimersByTimeAsync(0);
    polling.stop();
    await vi.advanceTimersByTimeAsync(QR_POLL_MS * 10);
    expect(getCheckoutOrder).toHaveBeenCalledTimes(1);
  });
});
