import { describe, expect, it } from "vitest";
import type { DeliveryProfile } from "../../api/types";
import {
  deliveryProfileBody,
  deliveryProfileErrors,
  deliveryText,
  deliveryValuesOf,
  EMPTY_DELIVERY,
  prefillFromProfile,
  type DeliveryValues,
} from "./deliveryForm";

const profile: DeliveryProfile = {
  firstName: "Софія",
  lastName: "Шевченко",
  phone: "+380671234567",
  deliveryMethod: "NP_WAREHOUSE",
  cityRef: "mock-kyiv",
  cityName: "Київ",
  warehouseRef: "mock-kyiv-12",
  warehouseName: "Відділення №12",
  address: null,
  updatedAt: "2026-12-07T10:00:00Z",
};

describe("«Дані для доставки»: the form model", () => {
  it("the saved profile as the form shows it: the phone in the mask, none = ''", () => {
    expect(deliveryValuesOf(profile)).toEqual({
      firstName: "Софія",
      lastName: "Шевченко",
      phone: "+380 67 123 45 67",
      deliveryMethod: "NP_WAREHOUSE",
      cityRef: "mock-kyiv",
      cityName: "Київ",
      warehouseRef: "mock-kyiv-12",
      warehouseName: "Відділення №12",
      address: "",
    });
  });

  it("the PUT body: trimmed, the phone normalized, only the chosen method's fields", () => {
    const courier: DeliveryValues = {
      ...deliveryValuesOf(profile),
      firstName: " Софія ",
      deliveryMethod: "NP_COURIER",
      address: " вул. Городоцька, 1 ",
    };
    expect(deliveryProfileBody(courier)).toEqual({
      firstName: "Софія",
      lastName: "Шевченко",
      phone: "+380671234567",
      deliveryMethod: "NP_COURIER",
      cityRef: "mock-kyiv",
      cityName: "Київ",
      warehouseRef: null,
      warehouseName: null,
      address: "вул. Городоцька, 1",
    });
  });

  it("the checks of /checkout: the recipient and the delivery together", () => {
    expect(deliveryProfileErrors(deliveryValuesOf(profile))).toEqual({});
    expect(deliveryProfileErrors(EMPTY_DELIVERY)).toEqual({
      firstName: "CHECKOUT_NAME_INVALID",
      lastName: "CHECKOUT_NAME_INVALID",
      phone: "CHECKOUT_PHONE_INVALID",
      cityRef: "DELIVERY_INVALID",
      warehouseRef: "DELIVERY_INVALID",
    });
    expect(
      deliveryProfileErrors({
        ...deliveryValuesOf(profile),
        deliveryMethod: "NP_COURIER",
        address: "ab",
      }),
    ).toEqual({ address: "DELIVERY_INVALID" });
  });

  it("the delivery line: «Нова Пошта, відділення №12, Київ»", () => {
    expect(deliveryText(profile)).toBe("Нова Пошта, відділення №12, Київ");
    expect(
      deliveryText({
        ...profile,
        deliveryMethod: "NP_POSTOMAT",
        warehouseName: "Поштомат №5",
      }),
    ).toBe("Нова Пошта, поштомат №5, Київ");
    expect(
      deliveryText({
        ...profile,
        deliveryMethod: "NP_COURIER",
        warehouseRef: null,
        warehouseName: null,
        address: "вул. Хрещатик, 1",
      }),
    ).toBe("Нова Пошта, курʼєром: вул. Хрещатик, 1, Київ");
  });
});

describe("prefillFromProfile: the saved profile over /checkout", () => {
  // What prefillFromBuyer put in from the account.
  const fromAccount = {
    ...EMPTY_DELIVERY,
    firstName: "Соня",
    phone: "+380 50 000 00 00",
    email: "sofia@mail.com",
  };

  it("nothing typed: the profile replaces the account's name and phone and fills the delivery", () => {
    const next = prefillFromProfile(fromAccount, profile, new Set());
    expect(next).toEqual({
      ...deliveryValuesOf(profile),
      email: "sofia@mail.com",
    });
  });

  it("what the buyer has typed stays", () => {
    const typed = { ...fromAccount, lastName: "Коваль" };
    const next = prefillFromProfile(typed, profile, new Set(["lastName"]));
    expect(next.lastName).toBe("Коваль");
    expect(next.firstName).toBe("Софія");
    expect(next.warehouseName).toBe("Відділення №12");
  });

  it("a delivery the buyer started is kept whole: no saved warehouse in another city", () => {
    const typed = {
      ...fromAccount,
      cityRef: "mock-lviv",
      cityName: "Львів",
    };
    const next = prefillFromProfile(
      typed,
      profile,
      new Set(["cityRef", "cityName"]),
    );
    expect(next.cityName).toBe("Львів");
    expect(next.warehouseRef).toBe("");
    expect(next.deliveryMethod).toBe("NP_WAREHOUSE");
    // The recipient still comes from the profile.
    expect(next.lastName).toBe("Шевченко");
  });

  it("no profile: unchanged", () => {
    expect(prefillFromProfile(fromAccount, null, new Set())).toBe(fromAccount);
  });
});
