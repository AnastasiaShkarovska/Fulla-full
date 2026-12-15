import { describe, expect, it } from "vitest";
import type { BrandOrderView, OrderDetails } from "../../api/types";
import { isPayable, nextPart, returnStep, stepOf } from "./paySteps";

function part(
  id: string,
  paymentStatus: BrandOrderView["paymentStatus"],
  status: BrandOrderView["status"] = "NEW",
): BrandOrderView {
  return {
    id,
    brandName: id === "a" ? "Bevza" : "Lileya",
    status,
    subtotalUah: 1000,
    paymentStatus,
    amountUah: 1000,
    items: [],
  };
}

function order(
  paymentStatus: OrderDetails["paymentStatus"],
  parts: BrandOrderView[],
): OrderDetails {
  return {
    number: "FUL-2026-000001",
    createdAt: "2026-12-15T10:00:00Z",
    contact: {
      firstName: "С",
      lastName: "Ш",
      phone: "+380501112233",
      email: "s@x.ua",
    },
    delivery: { method: "NP_WAREHOUSE", cityName: "Київ", warehouseName: "1" },
    paymentMethod: "CARD",
    paymentStatus,
    totalUah: 2000,
    brandOrders: parts,
  };
}

// ADR-0033: one payment per brand, into the brand's own LiqPay.
describe("paying an order of two brands", () => {
  it("pays the first unpaid part, or the asked one if it can be paid", () => {
    const o = order("PENDING", [part("a", "PAID"), part("b", "PENDING")]);
    expect(nextPart(o, null)?.id).toBe("b");
    expect(nextPart(o, "a")?.id).toBe("b"); // a is paid already
    expect(stepOf(o, nextPart(o, null)!)).toEqual({ index: 2, count: 2 });
    expect(nextPart(order("PAID", [part("a", "PAID")]), null)).toBeNull();
  });

  it("never pays a cancelled or refunded part", () => {
    expect(isPayable(part("a", "FAILED"))).toBe(true);
    expect(isPayable(part("a", "PENDING", "CANCELLED"))).toBe(false);
    expect(isPayable(part("a", "REFUNDED"))).toBe(false);
  });

  it("after a payment goes to the screen between the payments, or to «Дякуємо»", () => {
    const halfPaid = order("PENDING", [
      part("a", "PAID"),
      part("b", "PENDING"),
    ]);
    expect(returnStep(halfPaid, "a", false)).toEqual({
      kind: "next",
      paid: "a",
      failed: null,
    });
    expect(returnStep(halfPaid, "b", false)).toEqual({ kind: "wait" });
    expect(returnStep(halfPaid, "b", true)).toEqual({
      kind: "next",
      paid: null,
      failed: "b",
    });
    expect(
      returnStep(
        order("PAID", [part("a", "PAID"), part("b", "PAID")]),
        "b",
        false,
      ),
    ).toEqual({ kind: "success" });
  });

  it("an order of one brand keeps «Оплата не пройшла»", () => {
    const failed = order("FAILED", [part("a", "FAILED")]);
    expect(returnStep(failed, "a", false)).toEqual({ kind: "failed" });
  });
});
