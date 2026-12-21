import type {
  BuyerMe,
  ErrorCode,
  PaymentMethod,
  PlaceOrderRequest,
} from "../../api/types";
import {
  deliveryProfileBody,
  EMPTY_DELIVERY,
  EMPTY_PHONE,
  formatPhone,
  recipientErrors,
  type DeliveryValues,
} from "../../shared/delivery/deliveryForm";

export {
  deliveryErrors,
  formatPhone,
  normalizePhone,
} from "../../shared/delivery/deliveryForm";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * The /checkout form (ADR-0029). The same rules as the backend's CheckoutForm.java, for
 * instant feedback; the server stays the authority.
 */

export interface CheckoutValues extends DeliveryValues {
  email: string;
  paymentMethod: PaymentMethod;
  /**
   * «QR-кодом через застосунок банку»: a `CARD` payment whose page is shown as a QR code
   * (QrPayDialog); the server only ever sees `paymentMethod`.
   */
  payByQr: boolean;
  acceptTerms: boolean;
}

export type FieldErrors = Partial<Record<keyof CheckoutValues, ErrorCode>>;

export const EMPTY_CHECKOUT: CheckoutValues = {
  ...EMPTY_DELIVERY,
  email: "",
  paymentMethod: "CARD",
  payByQr: false,
  acceptTerms: false,
};

/** A logged-in buyer's contacts from the profile: name, email or phone. */
export function prefillFromBuyer(
  values: CheckoutValues,
  buyer: BuyerMe | null,
): CheckoutValues {
  if (buyer === null) return values;
  const [first = "", ...rest] = buyer.name.trim().split(/\s+/);
  return {
    ...values,
    firstName: values.firstName || first,
    lastName: values.lastName || rest.join(" "),
    email: values.email || (buyer.email ?? ""),
    phone:
      values.phone !== EMPTY_PHONE && values.phone !== ""
        ? values.phone
        : buyer.phone !== null
          ? formatPhone(buyer.phone)
          : values.phone,
  };
}

/** Контакти: the recipient (shared/delivery) and the email for the order's letters. */
export function contactErrors(values: CheckoutValues): FieldErrors {
  const errors: FieldErrors = recipientErrors(values);
  if (!EMAIL.test(values.email.trim()) || values.email.trim().length > 254) {
    errors.email = "CHECKOUT_EMAIL_INVALID";
  }
  return errors;
}

/**
 * «Зберегти ці дані для наступних замовлень»: only for a logged-in buyer; the buyer's own
 * choice, else on while nothing is saved yet (`saved` null; undefined = still loading).
 */
export function shouldSaveProfile(
  loggedIn: boolean,
  choice: boolean | null,
  saved: unknown,
): boolean {
  return loggedIn && (choice ?? saved === null);
}

export function confirmErrors(values: CheckoutValues): FieldErrors {
  return values.acceptTerms ? {} : { acceptTerms: "TERMS_NOT_ACCEPTED" };
}

/** Which step a field belongs to: a server error opens that step again. */
export function stepOf(field: string): 0 | 1 | 2 | 3 {
  if (["firstName", "lastName", "phone", "email"].includes(field)) return 0;
  if (
    ["deliveryMethod", "cityRef", "warehouseRef", "address"].includes(field)
  ) {
    return 1;
  }
  if (field === "paymentMethod") return 2;
  return 3;
}

export function toRequest(
  values: CheckoutValues,
  expectedTotalUah: number,
): PlaceOrderRequest {
  return {
    ...deliveryProfileBody(values),
    email: values.email.trim(),
    paymentMethod: values.paymentMethod,
    expectedTotalUah,
    acceptTerms: values.acceptTerms,
  };
}
