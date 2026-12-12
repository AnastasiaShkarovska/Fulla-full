import type { Language } from "./language";
import { APP_LANGUAGE } from "./locale";

/**
 * Price as the buyer sees it everywhere. UA: «2400 грн» — no thousands separator (US-08.2 CL).
 * EN: «2,400 UAH» (Intl en-GB). The API sends whole hryvnias (`priceUah`), so there are no
 * kopiyky to show.
 */
export function formatPriceIn(priceUah: number, language: Language): string {
  const value = Math.round(priceUah);
  return language === "EN"
    ? `${new Intl.NumberFormat("en-GB").format(value)} UAH`
    : `${value} грн`;
}

/** The price in the page's language (shared/locale.ts). */
export function formatPrice(priceUah: number): string {
  return formatPriceIn(priceUah, APP_LANGUAGE);
}
