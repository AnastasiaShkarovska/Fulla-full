import type { OrderDetails, PaymentRedirect } from "../../api/types";

/**
 * «QR-кодом через застосунок банку»: the same card payment (`CARD` on the server) shown as a QR
 * code, so the buyer pays from the phone while this window waits. Pure rules, the tests call
 * them.
 */

/** The QR code stays valid this long; then «Час вийшов» and «Показати новий QR». */
export const QR_TIMEOUT_MS = 10 * 60 * 1000;

/** How often the window asks whether the order is paid. */
export const QR_POLL_MS = 3000;

/** The page that posts a LiqPay form (LiqPay Checkout is opened by POST only). */
export const PAYMENT_HANDOFF_PATH = "/checkout/pay/go";

/** The only payment site the handoff page posts to. */
export const LIQPAY_ORIGIN = "https://www.liqpay.ua";

/** The address buyers open: FULLA_PUBLIC_BASE_URL, else this page's own origin. */
export function publicBase(
  configured: string | undefined,
  origin: string,
): string {
  const base =
    configured !== undefined && configured.trim() !== "" ? configured : origin;
  return base.trim().replace(/\/+$/, "");
}

/** localhost / 127.x / [::1]: a phone cannot open it. */
export function isLocalBase(base: string): boolean {
  try {
    const host = new URL(base).hostname;
    return (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host === "[::1]" ||
      host.startsWith("127.")
    );
  } catch {
    return true;
  }
}

/**
 * What the QR code opens: the payment page of this order under the public address.
 * - the fake provider's page (a path of this site) → base + path;
 * - another site by GET → as it is;
 * - LiqPay Checkout (a form POST of `data` + `signature`) → this site's handoff page, which
 *   posts the same form there (a QR code can only hold a link).
 */
export function qrTarget(redirect: PaymentRedirect, base: string): string {
  if (redirect.method === "GET") {
    return redirect.url.startsWith("/")
      ? `${base}${redirect.url}`
      : redirect.url;
  }
  const query = new URLSearchParams({ to: redirect.url, ...redirect.fields });
  return `${base}${PAYMENT_HANDOFF_PATH}?${query.toString()}`;
}

/**
 * The handoff page's form, read back from its URL; null when it would post anywhere but LiqPay
 * Checkout (the page never becomes an open redirect).
 */
export function handoffRedirect(
  params: URLSearchParams,
): PaymentRedirect | null {
  const to = params.get("to") ?? "";
  let url: URL;
  try {
    url = new URL(to);
  } catch {
    return null;
  }
  if (url.origin !== LIQPAY_ORIGIN) return null;
  const data = params.get("data");
  const signature = params.get("signature");
  if (data === null || signature === null) return null;
  return { url: url.toString(), method: "POST", fields: { data, signature } };
}

/** «09:59»: minutes and seconds left, never below 00:00. */
export function formatTimer(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export type QrPayState = "wait" | "paid" | "failed";

/** The order as the window sees it while waiting: paid → «Дякуємо», failed → «Оплата не пройшла». */
export function qrPayState(order: OrderDetails | undefined): QrPayState {
  if (order === undefined) return "wait";
  if (order.paymentStatus === "PAID" || order.paymentStatus === "COD") {
    return "paid";
  }
  if (order.paymentStatus === "FAILED") return "failed";
  return "wait";
}

/** Where the window goes once the order is decided; null while it waits. */
export function qrPayPath(
  state: QrPayState,
  orderNumber: string,
): string | null {
  const number = encodeURIComponent(orderNumber);
  if (state === "paid") return `/checkout/success?order=${number}`;
  if (state === "failed") return `/checkout/failed?order=${number}`;
  return null;
}

/**
 * «Інший спосіб оплати»: the order exists already (a card payment), so the buyer goes to its
 * payment page, «Оплатити» there opens the card payment on this device; nothing is lost.
 */
export function otherMethodPath(orderNumber: string): string {
  return `/checkout/pay?order=${encodeURIComponent(orderNumber)}`;
}

/**
 * Asks the order every QR_POLL_MS until it is paid or failed (then `onDecided` once) or the
 * deadline passes. A failed request is simply asked again. `stop()` on closing the window.
 */
export function pollPayment(options: {
  fetchOrder: () => Promise<OrderDetails>;
  onDecided: (state: Exclude<QrPayState, "wait">) => void;
  /** Date.now() after which nothing is asked any more (the QR code's 10 minutes). */
  deadline: number;
  now?: () => number;
  intervalMs?: number;
}): { stop: () => void } {
  const now = options.now ?? Date.now;
  const interval = options.intervalMs ?? QR_POLL_MS;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const ask = async () => {
    if (stopped || now() > options.deadline) return;
    // A request that failed counts as «still waiting»: asked again.
    const state: QrPayState = await options
      .fetchOrder()
      .then(qrPayState, () => "wait" as const);
    if (stopped) return;
    if (state !== "wait") {
      stopped = true;
      options.onDecided(state);
      return;
    }
    timer = setTimeout(() => void ask(), interval);
  };
  void ask();
  return {
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
