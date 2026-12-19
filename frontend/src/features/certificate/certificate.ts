/**
 * «Сертифікат FULLA» (/certificate): a demo showcase like FULLA+ — no payment, no codes, nothing
 * sent to the server. The amounts, the form's rules and the keyboard of the amounts' radiogroup.
 */
import type { BrandSummary } from "../../api/types";
import { EMAIL, EMAIL_MAX } from "../../shared/validation";

/** The amounts of the certificate, in UAH, in the order of the pills. Змінити тут. */
export const CERTIFICATE_AMOUNTS_UAH = [
  1000, 2000, 3500, 5000, 10000, 15000, 20000,
] as const;

export type CertificateAmount = (typeof CERTIFICATE_AMOUNTS_UAH)[number];

/** Chosen when the page opens. */
export const DEFAULT_CERTIFICATE_AMOUNT: CertificateAmount = 5000;

/** «Привітання»: at most this many characters. */
export const GREETING_MAX = 300;

/** «Кому» and «Від кого»: at most this many characters. */
export const NAME_MAX = 60;

export interface CertificateForm {
  to: string;
  email: string;
  from: string;
  greeting: string;
}

export const EMPTY_CERTIFICATE_FORM: CertificateForm = {
  to: "",
  email: "",
  from: "",
  greeting: "",
};

export type CertificateError =
  "EMAIL_REQUIRED" | "EMAIL_FORMAT" | "GREETING_TOO_LONG";

export type CertificateErrors = Partial<
  Record<keyof CertificateForm, CertificateError>
>;

/** The form's errors: the email is required and well-formed, the greeting ≤ 300 characters. */
export function certificateErrors(form: CertificateForm): CertificateErrors {
  const errors: CertificateErrors = {};
  const email = form.email.trim();
  if (email === "") errors.email = "EMAIL_REQUIRED";
  else if (email.length > EMAIL_MAX || !EMAIL.test(email)) {
    errors.email = "EMAIL_FORMAT";
  }
  if ([...form.greeting].length > GREETING_MAX) {
    errors.greeting = "GREETING_TOO_LONG";
  }
  return errors;
}

/**
 * The radiogroup's keyboard: ←/↑ the previous amount, →/↓ the next (round), Home the first,
 * End the last. Any other key: null (the browser keeps it).
 */
export function amountAfterKey(
  current: CertificateAmount,
  key: string,
): CertificateAmount | null {
  const amounts = CERTIFICATE_AMOUNTS_UAH;
  const at = amounts.indexOf(current);
  const last = amounts.length - 1;
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return amounts[at === last ? 0 : at + 1]!;
    case "ArrowLeft":
    case "ArrowUp":
      return amounts[at === 0 ? last : at - 1]!;
    case "Home":
      return amounts[0];
    case "End":
      return amounts[last]!;
    default:
      return null;
  }
}

/** «N українських брендів»: the brands that have published cards now. */
export function brandsWithProducts(brands: readonly BrandSummary[]): number {
  return brands.filter((brand) => brand.productCount > 0).length;
}
