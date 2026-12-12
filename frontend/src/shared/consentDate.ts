import { APP_LOCALE } from "./locale";
const consentDate = new Intl.DateTimeFormat(APP_LOCALE, {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  // The page's language (shared/locale.ts); a fixed zone keeps the date the same on every laptop.
  timeZone: "Europe/Kyiv",
});

/** ISO-8601 UTC timestamp of the API (consentGivenAt) → «23.11.2026». */
export function formatConsentDate(iso: string): string {
  return consentDate.format(new Date(iso));
}
