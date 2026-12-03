import { describe, expect, it } from "vitest";
import type { ProductVariant } from "../../api/types";
import {
  chosenVariant,
  maxQuantity,
  ONE_SIZE_VARIANT,
  sizeName,
  stockNote,
} from "./cartView";

const variant = (
  id: string,
  patch: Partial<ProductVariant> = {},
): ProductVariant => ({
  id,
  size: id.toUpperCase(),
  color: "",
  available: true,
  ...patch,
});

describe("cart view helpers", () => {
  it("names the one size", () => {
    expect(sizeName(ONE_SIZE_VARIANT)).toBe("Єдиний розмір");
    expect(sizeName("M")).toBe("M");
  });

  it("shows sold out, made to order and low stock", () => {
    expect(stockNote(variant("s", { available: false, stock: 0 }))).toBe(
      "немає",
    );
    expect(stockNote(variant("s"))).toBe("під замовлення");
    expect(stockNote(variant("s", { stock: 2 }))).toBe("залишилось 2");
    expect(stockNote(variant("s", { stock: 10 }))).toBeNull();
  });

  it("needs a size unless the card has only one", () => {
    const sizes = [
      variant("s"),
      variant("m"),
      variant("l", { available: false }),
    ];
    expect(chosenVariant(sizes, null)).toBeNull();
    expect(chosenVariant(sizes, "m")?.id).toBe("m");
    expect(chosenVariant(sizes, "l")).toBeNull();
    expect(chosenVariant([variant("one")], null)?.id).toBe("one");
  });

  it("limits the quantity by stock and by 99", () => {
    expect(maxQuantity({ stock: 3 })).toBe(3);
    expect(maxQuantity({ stock: 500 })).toBe(99);
    expect(maxQuantity({ stock: undefined })).toBe(99);
  });
});
