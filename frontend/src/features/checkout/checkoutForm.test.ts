import { describe, expect, it } from "vitest";
import {
  confirmErrors,
  contactErrors,
  deliveryErrors,
  EMPTY_CHECKOUT,
  formatPhone,
  normalizePhone,
  prefillFromBuyer,
  stepOf,
  toRequest,
  type CheckoutValues,
} from "./checkoutForm";

const valid: CheckoutValues = {
  ...EMPTY_CHECKOUT,
  firstName: "Олена",
  lastName: "Коваль",
  phone: "+380 67 123 45 67",
  email: "olena@example.com",
  cityRef: "mock-kyiv",
  cityName: "Київ",
  warehouseRef: "mock-kyiv-1",
  warehouseName: "Відділення №1",
  acceptTerms: true,
};

// The same examples as CheckoutForm.normalizePhone in OrderFlowTest (backend).
describe("normalizePhone", () => {
  it.each([
    ["+380671234567", "+380671234567"],
    ["+38 (067) 123-45-67", "+380671234567"],
    ["0671234567", "+380671234567"],
    ["671234567", "+380671234567"],
    ["380671234567", "+380671234567"],
  ])("%s → %s", (raw, expected) => {
    expect(normalizePhone(raw)).toBe(expected);
  });

  it.each([
    "",
    "+380",
    "12345",
    "+1 202 555 0100",
    "067-ABC-45-67",
    "06712345678",
  ])("rejects %s", (raw) => {
    expect(normalizePhone(raw)).toBeNull();
  });
});

describe("formatPhone (mask)", () => {
  it("keeps the +380 prefix and groups the digits", () => {
    expect(formatPhone("")).toBe("+380");
    expect(formatPhone("+38067")).toBe("+380 67");
    expect(formatPhone("0671234567")).toBe("+380 67 123 45 67");
    expect(formatPhone("+380 67 123 45 67 89")).toBe("+380 67 123 45 67");
  });
});

describe("checkout steps", () => {
  it("accepts a complete form", () => {
    expect(contactErrors(valid)).toEqual({});
    expect(deliveryErrors(valid)).toEqual({});
    expect(confirmErrors(valid)).toEqual({});
  });

  it("names the wrong contact fields", () => {
    expect(
      contactErrors({ ...valid, firstName: "1", phone: "123", email: "a@b" }),
    ).toEqual({
      firstName: "CHECKOUT_NAME_INVALID",
      phone: "CHECKOUT_PHONE_INVALID",
      email: "CHECKOUT_EMAIL_INVALID",
    });
  });

  it("needs a city and a warehouse, or an address for the courier", () => {
    expect(deliveryErrors({ ...valid, warehouseRef: "" })).toEqual({
      warehouseRef: "DELIVERY_INVALID",
    });
    expect(deliveryErrors({ ...valid, cityRef: "" }).cityRef).toBe(
      "DELIVERY_INVALID",
    );
    const courier = { ...valid, deliveryMethod: "NP_COURIER" as const };
    expect(deliveryErrors({ ...courier, address: "1" })).toEqual({
      address: "DELIVERY_INVALID",
    });
    expect(deliveryErrors({ ...courier, address: "вул. Хрещатик, 1" })).toEqual(
      {},
    );
  });

  it("needs the terms checkbox", () => {
    expect(confirmErrors({ ...valid, acceptTerms: false })).toEqual({
      acceptTerms: "TERMS_NOT_ACCEPTED",
    });
  });

  it("sends a server field error back to its step", () => {
    expect(stepOf("phone")).toBe(0);
    expect(stepOf("warehouseRef")).toBe(1);
    expect(stepOf("paymentMethod")).toBe(2);
    expect(stepOf("acceptTerms")).toBe(3);
  });
});

describe("toRequest", () => {
  it("sends the normalized phone and the total the buyer saw", () => {
    const body = toRequest(valid, 2400);
    expect(body.phone).toBe("+380671234567");
    expect(body.expectedTotalUah).toBe(2400);
    expect(body.address).toBeNull();
    expect(body.warehouseRef).toBe("mock-kyiv-1");
  });

  it("drops the warehouse for the courier", () => {
    const body = toRequest(
      { ...valid, deliveryMethod: "NP_COURIER", address: " вул. Хрещатик, 1 " },
      100,
    );
    expect(body.warehouseRef).toBeNull();
    expect(body.address).toBe("вул. Хрещатик, 1");
  });
});

describe("prefillFromBuyer", () => {
  it("fills empty contacts from the profile and keeps what was typed", () => {
    const buyer = {
      name: "Олена Коваль",
      email: "olena@example.com",
      phone: "+380671234567",
    } as unknown as Parameters<typeof prefillFromBuyer>[1];
    const filled = prefillFromBuyer(EMPTY_CHECKOUT, buyer);
    expect(filled.firstName).toBe("Олена");
    expect(filled.lastName).toBe("Коваль");
    expect(filled.phone).toBe("+380 67 123 45 67");
    expect(
      prefillFromBuyer({ ...EMPTY_CHECKOUT, firstName: "Оля" }, buyer)
        .firstName,
    ).toBe("Оля");
    expect(prefillFromBuyer(EMPTY_CHECKOUT, null)).toBe(EMPTY_CHECKOUT);
  });
});
