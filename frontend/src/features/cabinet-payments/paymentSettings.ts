import type {
  BrandStats,
  MonthStats,
  PaymentSettings,
  PaymentSettingsRequest,
  PaymentSettingsStatus,
} from "../../api/types";

/** The form of «Оплата»: the private key field is always empty at the start (it is never sent back). */
export interface PaymentSettingsForm {
  publicKey: string;
  privateKey: string;
  sandbox: boolean;
  codEnabled: boolean;
}

export function formOf(
  settings: PaymentSettings | undefined,
): PaymentSettingsForm {
  return {
    publicKey: settings?.publicKey ?? "",
    privateKey: "",
    sandbox: settings?.sandbox ?? true,
    codEnabled: settings?.codEnabled ?? false,
  };
}

/** The PUT body: keys stripped of spaces around (a copy from the LiqPay cabinet often has them). */
export function requestOf(form: PaymentSettingsForm): PaymentSettingsRequest {
  return {
    publicKey: form.publicKey.trim(),
    privateKey: form.privateKey.trim(),
    sandbox: form.sandbox,
    codEnabled: form.codEnabled,
  };
}

/** The colour of the status badge. */
export function statusTone(
  status: PaymentSettingsStatus,
): "ok" | "warn" | "error" | "none" {
  switch (status) {
    case "VERIFIED":
      return "ok";
    case "NOT_VERIFIED":
      return "warn";
    case "ERROR":
      return "error";
    case "NOT_CONFIGURED":
      return "none";
  }
}

/** «Перевірити ключі» is possible once keys are saved. */
export function canVerify(settings: PaymentSettings | undefined): boolean {
  return (
    settings !== undefined &&
    settings.status !== "NOT_CONFIGURED" &&
    (settings.publicKey ?? "") !== ""
  );
}

/** The sums of the months shown. */
export function totals(
  months: readonly MonthStats[],
): Omit<MonthStats, "month"> {
  return months.reduce(
    (sum, m) => ({
      orders: sum.orders + m.orders,
      paid: sum.paid + m.paid,
      delivered: sum.delivered + m.delivered,
      paidUah: sum.paidUah + m.paidUah,
      clicks: sum.clicks + m.clicks,
      likes: sum.likes + m.likes,
    }),
    { orders: 0, paid: 0, delivered: 0, paidUah: 0, clicks: 0, likes: 0 },
  );
}

/** "2026-12" → «грудень 2026» / "December 2026" in the page's language. */
export function monthLabel(month: string, locale: string): string {
  const [year, m] = month.split("-").map(Number);
  if (
    year === undefined ||
    m === undefined ||
    Number.isNaN(year) ||
    Number.isNaN(m)
  ) {
    return month;
  }
  return new Date(Date.UTC(year, m - 1, 1)).toLocaleDateString(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** The planned rate as text: "10" / "7.5". */
export function rateText(commission: BrandStats["commission"]): string {
  return String(Number(commission.ratePercent));
}
