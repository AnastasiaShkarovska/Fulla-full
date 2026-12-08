import type {
  DeliveryMethod,
  DeliveryProfile,
  DeliveryProfileRequest,
  ErrorCode,
} from "../../api/types";
import { deliveryProfileTexts as t } from "../messages.uk";

/**
 * The recipient and the Nova Poshta delivery as typed: shared by /checkout (ADR-0029) and
 * «Дані для доставки» on /account. The same rules as the backend's CheckoutForm.java
 * (checkRecipient, checkDelivery), for instant feedback; the server stays the authority.
 */
export interface DeliveryValues {
  firstName: string;
  lastName: string;
  phone: string;
  deliveryMethod: DeliveryMethod;
  cityRef: string;
  cityName: string;
  warehouseRef: string;
  warehouseName: string;
  address: string;
}

export type DeliveryFieldErrors = Partial<
  Record<keyof DeliveryValues, ErrorCode>
>;

/** An empty phone field: the mask's «+380». */
export const EMPTY_PHONE = "+380";

export const EMPTY_DELIVERY: DeliveryValues = {
  firstName: "",
  lastName: "",
  phone: EMPTY_PHONE,
  deliveryMethod: "NP_WAREHOUSE",
  cityRef: "",
  cityName: "",
  warehouseRef: "",
  warehouseName: "",
  address: "",
};

/** The fields of the delivery itself (not the recipient): taken or left together. */
export const DELIVERY_PLACE_FIELDS = [
  "deliveryMethod",
  "cityRef",
  "cityName",
  "warehouseRef",
  "warehouseName",
  "address",
] as const satisfies readonly (keyof DeliveryValues)[];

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
  return [EMPTY_PHONE, ...parts].join(" ");
}

const NAME = /^[\p{L}][\p{L}'’ -]{0,49}$/u;
const REF = /^[A-Za-z0-9-]{1,64}$/;

/** A city picked from the list: its ref and name; the warehouse of the old city is gone. */
export function cityPatch(city: {
  ref: string;
  name: string;
}): Partial<DeliveryValues> {
  return {
    cityRef: city.ref,
    cityName: city.name,
    warehouseRef: "",
    warehouseName: "",
  };
}

/** Імʼя, прізвище, телефон: the first failing code per field. */
export function recipientErrors(values: DeliveryValues): DeliveryFieldErrors {
  const errors: DeliveryFieldErrors = {};
  if (!NAME.test(values.firstName.trim())) {
    errors.firstName = "CHECKOUT_NAME_INVALID";
  }
  if (!NAME.test(values.lastName.trim())) {
    errors.lastName = "CHECKOUT_NAME_INVALID";
  }
  if (normalizePhone(values.phone) === null) {
    errors.phone = "CHECKOUT_PHONE_INVALID";
  }
  return errors;
}

/** The city, then a warehouse / postomat, or an address of 5–300 letters for the courier. */
export function deliveryErrors(values: DeliveryValues): DeliveryFieldErrors {
  const errors: DeliveryFieldErrors = {};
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

/** The whole «Дані для доставки» form of /account. */
export function deliveryProfileErrors(
  values: DeliveryValues,
): DeliveryFieldErrors {
  return { ...recipientErrors(values), ...deliveryErrors(values) };
}

/** The saved profile as the form shows it: the phone in the mask, none = "". */
export function deliveryValuesOf(profile: DeliveryProfile): DeliveryValues {
  return {
    firstName: profile.firstName,
    lastName: profile.lastName,
    phone: formatPhone(profile.phone),
    deliveryMethod: profile.deliveryMethod,
    cityRef: profile.cityRef,
    cityName: profile.cityName,
    warehouseRef: profile.warehouseRef ?? "",
    warehouseName: profile.warehouseName ?? "",
    address: profile.address ?? "",
  };
}

/** PUT /api/me/delivery-profile: trimmed, the phone normalized, only the chosen method's fields. */
export function deliveryProfileBody(
  values: DeliveryValues,
): DeliveryProfileRequest {
  const courier = values.deliveryMethod === "NP_COURIER";
  return {
    firstName: values.firstName.trim(),
    lastName: values.lastName.trim(),
    phone: normalizePhone(values.phone) ?? values.phone,
    deliveryMethod: values.deliveryMethod,
    cityRef: values.cityRef,
    cityName: values.cityName,
    warehouseRef: courier ? null : values.warehouseRef,
    warehouseName: courier ? null : values.warehouseName,
    address: courier ? values.address.trim() : null,
  };
}

/**
 * The saved profile over a form, field by field, except what the buyer has typed (`touched`).
 * The delivery is taken whole or not at all: a saved warehouse never lands in a city the buyer
 * chose. Used by /checkout on top of the account's name and phone (prefillFromBuyer).
 */
export function prefillFromProfile<V extends DeliveryValues>(
  values: V,
  profile: DeliveryProfile | null,
  touched: ReadonlySet<string>,
): V {
  if (profile === null) return values;
  const saved = deliveryValuesOf(profile);
  const next: V = { ...values };
  for (const field of ["firstName", "lastName", "phone"] as const) {
    if (!touched.has(field)) next[field] = saved[field];
  }
  if (!DELIVERY_PLACE_FIELDS.some((field) => touched.has(field))) {
    for (const field of DELIVERY_PLACE_FIELDS) {
      (next as DeliveryValues)[field] = saved[field] as never;
    }
  }
  return next;
}

/** «Відділення №12» → «відділення №12» inside a sentence. */
function lowerFirst(text: string): string {
  return text.charAt(0).toLocaleLowerCase("uk") + text.slice(1);
}

/**
 * «Нова Пошта, відділення №12, Київ»; «Нова Пошта, поштомат №5, Львів»;
 * «Нова Пошта, курʼєром: вул. Городоцька, 1, Львів». The saved profile or the /checkout form.
 */
export function deliveryText(
  profile: Pick<DeliveryProfile, "deliveryMethod" | "cityName"> & {
    warehouseName: string | null;
    address: string | null;
  },
): string {
  const target =
    profile.deliveryMethod === "NP_COURIER"
      ? t.courier(profile.address ?? "")
      : lowerFirst(profile.warehouseName ?? "");
  return `${t.carrier}, ${target}, ${profile.cityName}`;
}
