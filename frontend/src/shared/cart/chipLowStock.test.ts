import { describe, expect, it } from "vitest";
import type { ProductVariant } from "../../api/types";
import { chipLowStock } from "./AddToCart";

const variant = (size: string, extra: Partial<ProductVariant> = {}) => ({
  id: size,
  size,
  color: "",
  available: true,
  ...extra,
});

describe("the size chips on the card's back: the front's 1–2 badge", () => {
  it("takes the count from the card's own size", () => {
    const sizes = [
      { label: "S", available: true, quantity: 1 },
      { label: "M", available: true, quantity: 2 },
      { label: "L", available: true, quantity: 5 },
      { label: "XL", available: true },
    ];
    expect(chipLowStock(variant("S"), sizes)).toBe(1);
    expect(chipLowStock(variant("M"), sizes)).toBe(2);
    expect(chipLowStock(variant("L"), sizes)).toBeNull();
    expect(chipLowStock(variant("XL", { stock: 1 }), sizes)).toBeNull();
  });

  it("falls back to the variant's stock; never on a sold-out size", () => {
    expect(chipLowStock(variant("S", { stock: 2 }), undefined)).toBe(2);
    expect(chipLowStock(variant("S", { stock: 3 }), undefined)).toBeNull();
    expect(
      chipLowStock(variant("S", { stock: 1, available: false }), undefined),
    ).toBeNull();
  });
});
