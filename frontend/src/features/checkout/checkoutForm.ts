import { z } from "zod";
import type {
  BuyerMe,
  DeliveryMethod,
  ErrorCode,
  PaymentMethod,
  PlaceOrderRequest,
} from "../../api/types";

/**
 * The /checkout form (ADR-0029). The same rules as the backend's CheckoutForm.java, for
 * instant feedback; the server stays the authority.
 */

export interface CheckoutValues {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  deliveryMethod: DeliveryMethod;
  cityRef: string;
  cityName: string;
  warehouseRef: string;
  warehouseName: string;
  address: string;
  paymentMethod: PaymentMethod;
  acceptTerms: boolean;
}

export type FieldErrors = Partial<Record<keyof CheckoutValues, ErrorCode>>;

export const EMPTY_CHECKOUT: CheckoutValues = {
  firstName: "",
  lastName: "",
  phone: "+380",
  email: "",
  deliveryMethod: "NP_WAREHOUSE",
  cityRef: "",
  cityName: "",
  warehouseRef: "",
  warehouseName: "",
  address: "",
  paymentMethod: "CARD",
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
      values.phone !== "+380" && values.phone !== ""
        ? values.phone
        : buyer.phone !== null
          ? formatPhone(buyer.phone)
          : values.phone,
  };
}

/** «+38 (067) 123-45-67», «0671234567», «671234567» → «+380671234567»; anything else → null. */
export function normalizePhone(raw: string): string | null {
  let digits = raw.replace(/[\s()-]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (!/^\d+$/.test(digits)) return null;
  if (digits.length === 12 && digits.startsWith("380")) return `+${digits}`;
  if (digits.length === 10 && digits.startsWith("0")) return `+38${digits}`;
  if (digits.length === 9 && !digits.startsWith("0")) return `+380${digits}`;
  return null;
}

/**
 * The phone mask while typing: always starts with «+380», then «XX XXX XX XX».
 * «0671234567» pasted → «+380 67 123 45 67».
 */
export function formatPhone(input: string): string {
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("380")) digits = digits.slice(3);
  else if (digits.startsWith("80")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = digits.slice(1);
  digits = digits.slice(0, 9);
  const parts = [
    digits.slice(0, 2),
    digits.slice(2, 5),
    digits.slice(5, 7),
    digits.slice(7, 9),
  ].filter((part) => part !== "");
  return ["+380", ...parts].join(" ");
}

const NAME = /^[\p{L}][\p{L}'’ -]{0,49}$/u;
const REF = /^[A-Za-z0-9-]{1,64}$/;

const contactsSchema = z.object({
  firstName: z.string().trim().regex(NAME),
  lastName: z.string().trim().regex(NAME),
  phone: z.string().refine((value) => normalizePhone(value) !== null),
  email: z
    .string()
    .trim()
    .max(254)
    .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/),
});

const CONTACT_CODES: Record<string, ErrorCode> = {
  firstName: "CHECKOUT_NAME_INVALID",
  lastName: "CHECKOUT_NAME_INVALID",
  phone: "CHECKOUT_PHONE_INVALID",
  email: "CHECKOUT_EMAIL_INVALID",
};

export function contactErrors(values: CheckoutValues): FieldErrors {
  const result = contactsSchema.safeParse(values);
  const errors: FieldErrors = {};
  if (!result.success) {
    for (const issue of result.error.issues) {
      const field = String(issue.path[0]) as keyof CheckoutValues;
      errors[field] ??= CONTACT_CODES[field] ?? "VALIDATION_FAILED";
    }
  }
  return errors;
}

export function deliveryErrors(values: CheckoutValues): FieldErrors {
  const errors: FieldErrors = {};
  if (!REF.test(values.cityRef) || values.cityName.trim() === "") {
    errors.cityRef = "DELIVERY_INVALID";
  }
  if (values.deliveryMethod === "NP_COURIER") {
    const length = values.address.trim().length;
    if (length < 5 || length > 300) errors.address = "DELIVERY_INVALID";
  } else if (
    !REF.test(values.warehouseRef) ||
    values.warehouseName.trim() === ""
  ) {
    errors.warehouseRef = "DELIVERY_INVALID";
  }
  return errors;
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
  const courier = values.deliveryMethod === "NP_COURIER";
  return {
    firstName: values.firstName.trim(),
    lastName: values.lastName.trim(),
    phone: normalizePhone(values.phone) ?? values.phone,
    email: values.email.trim(),
    deliveryMethod: values.deliveryMethod,
    cityRef: values.cityRef,
    cityName: values.cityName,
    warehouseRef: courier ? null : values.warehouseRef,
    warehouseName: courier ? null : values.warehouseName,
    address: courier ? values.address.trim() : null,
    paymentMethod: values.paymentMethod,
    expectedTotalUah,
    acceptTerms: values.acceptTerms,
  };
}
