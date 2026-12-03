import { describe, expect, it } from "vitest";
import { toInputs, toRows } from "../cabinet-products/StockEditor";
import { isValidTtn, normalizeTtn } from "./api";

describe("TTN", () => {
  it("is 14 digits; spaces are dropped", () => {
    expect(isValidTtn(normalizeTtn("2045 0000 0000 00"))).toBe(true);
    expect(isValidTtn("2045000000000")).toBe(false);
    expect(isValidTtn("20450000000000a")).toBe(false);
  });
});

describe("stock editor rows", () => {
  it("round-trips: empty stock = під замовлення (null)", () => {
    const rows = toRows({
      variants: [
        {
          id: "1",
          size: "S",
          color: "",
          sku: "A-1",
          stock: 3,
          available: true,
        },
        { id: "2", size: "M", color: "", available: true },
      ],
    });
    expect(rows).toEqual([
      { size: "S", color: "", sku: "A-1", stock: "3" },
      { size: "M", color: "", sku: "", stock: "" },
    ]);
    expect(
      toInputs([...rows, { size: " ", color: "", sku: "", stock: "1" }]),
    ).toEqual([
      { size: "S", color: "", sku: "A-1", stock: 3 },
      { size: "M", color: "", sku: null, stock: null },
    ]);
  });
});
