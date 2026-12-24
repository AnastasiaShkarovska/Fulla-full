import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type {
  ReturnDetails,
  ReturnOptions,
  ReturnSummary,
} from "../../api/types";
import {
  adminTexts,
  brandReturnsTexts,
  returnsTexts as t,
} from "../../shared/messages";
import { formatPrice } from "../../shared/price";
import { AdminReturnView, adminTabOf } from "../admin/AdminPages";
import { BrandReturnCardView } from "../cabinet-returns/BrandReturnsPage";
import {
  addressOf,
  brandButtons,
  lineLabel,
  newRequestsCount,
} from "../cabinet-returns/logic";
import { ReturnSettingsView } from "../cabinet-returns/ReturnSettingsPanel";
import { ReturnLinks } from "../orders/MyOrdersPage";
import {
  buyerActions,
  emptyReturnForm,
  estimatedRefund,
  returnFormProblems,
  shippingPayerFor,
  timelineSteps,
  toCreateRequest,
} from "./logic";
import { ReturnDetailsView } from "./ReturnDetailsPage";
import { ReturnFormView } from "./ReturnForm";
import {
  MyRequests,
  ReturnsGuestView,
  ReturnsLayout,
  returnFormPath,
} from "./ReturnsPage";

// Returns and exchanges (ADR-0034): the buyer's pages, the brand's cards and settings, the admin.

function html(node: ReactNode): string {
  return renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}

const text = (s: string) => s.replace(/'/g, "&#x27;").replace(/"/g, "&quot;");

const options: ReturnOptions = {
  brandOrderId: "bo1",
  orderNumber: "FL-1001",
  brandName: "Lileya",
  deliveredAt: "2026-12-10T10:00:00Z",
  deadline: "2026-12-24T10:00:00Z",
  open: true,
  paymentMethod: "CARD",
  returnShippingPayer: "BRAND_IF_DEFECT",
  shippingPayerByReason: {
    WRONG_SIZE: "BUYER",
    DISLIKED: "BUYER",
    DEFECT: "BRAND",
    WRONG_ITEM: "BRAND",
    OTHER: "BUYER",
  },
  photoRequiredFor: ["DEFECT", "WRONG_ITEM"],
  items: [
    {
      orderItemId: "i1",
      productName: "Сукня",
      size: "S",
      color: null,
      unitPriceUah: 2400,
      quantity: 2,
      returnableQuantity: 2,
      exchangeOptions: [{ variantId: "vM", size: "M", color: null, stock: 2 }],
    },
  ],
};

const details: ReturnDetails = {
  id: "r1",
  status: "APPROVED",
  type: "RETURN",
  reason: "WRONG_SIZE",
  shippingPayer: "BUYER",
  paymentMethod: "CARD",
  refundAmountUah: 2400,
  orderNumber: "FL-1001",
  brandOrderId: "bo1",
  brandName: "Lileya",
  items: [
    {
      orderItemId: "i1",
      productName: "Сукня",
      size: "S",
      unitPriceUah: 2400,
      quantity: 1,
    },
  ],
  photos: [],
  history: [
    { to: "REQUESTED", actor: "BUYER", at: "2026-12-11T10:00:00Z" },
    {
      from: "REQUESTED",
      to: "APPROVED",
      actor: "BRAND",
      at: "2026-12-12T10:00:00Z",
    },
  ],
  refunds: [],
  createdAt: "2026-12-11T10:00:00Z",
  updatedAt: "2026-12-12T10:00:00Z",
};

const summary: ReturnSummary = {
  id: "r1",
  status: "REQUESTED",
  type: "EXCHANGE",
  reason: "WRONG_SIZE",
  orderNumber: "FL-1001",
  brandName: "Lileya",
  itemsCount: 1,
  refundAmountUah: 0,
  paymentMethod: "CARD",
  items: [
    {
      productName: "Сукня",
      size: "S",
      quantity: 1,
      exchangeSize: "M",
    },
  ],
  createdAt: "2026-12-11T10:00:00Z",
  updatedAt: "2026-12-11T10:00:00Z",
};

describe("the request form's rules", () => {
  it("needs an item, an exchange size, a reason and a photo for a defect", () => {
    expect(returnFormProblems(emptyReturnForm, options)).toEqual({
      items: "pickItem",
      reason: "pickReason",
    });
    const exchange = {
      ...emptyReturnForm,
      type: "EXCHANGE" as const,
      selected: { i1: 1 },
      reason: "DEFECT" as const,
    };
    expect(returnFormProblems(exchange, options)).toEqual({
      exchange: "pickExchange",
      photos: "photosRequired",
    });
    expect(
      returnFormProblems(
        { ...exchange, exchange: { i1: "vM" }, photoCount: 1 },
        options,
      ),
    ).toEqual({});
    expect(
      returnFormProblems(
        { ...exchange, exchange: { i1: "vM" }, photoCount: 4 },
        options,
      ).photos,
    ).toBe("tooManyPhotos");
    expect(
      returnFormProblems(
        {
          ...emptyReturnForm,
          selected: { i1: 1 },
          reason: "OTHER",
          comment: "x".repeat(501),
        },
        options,
      ).comment,
    ).toBe("commentTooLong");
  });

  it("sends the contract's JSON: the exchange variant only for an exchange", () => {
    expect(
      toCreateRequest("bo1", {
        ...emptyReturnForm,
        selected: { i1: 2 },
        exchange: { i1: "vM" },
        reason: "WRONG_SIZE",
        comment: "  ",
      }),
    ).toEqual({
      brandOrderId: "bo1",
      type: "RETURN",
      reason: "WRONG_SIZE",
      items: [{ orderItemId: "i1", quantity: 2 }],
    });
    expect(
      toCreateRequest("bo1", {
        ...emptyReturnForm,
        type: "EXCHANGE",
        selected: { i1: 1 },
        exchange: { i1: "vM" },
        reason: "WRONG_SIZE",
        comment: " Мала ",
      }),
    ).toEqual({
      brandOrderId: "bo1",
      type: "EXCHANGE",
      reason: "WRONG_SIZE",
      comment: "Мала",
      items: [{ orderItemId: "i1", quantity: 1, exchangeVariantId: "vM" }],
    });
  });

  it("knows who pays the shipping and about what comes back", () => {
    expect(shippingPayerFor(options, null)).toBeNull();
    expect(shippingPayerFor(options, "DEFECT")).toBe("BRAND");
    expect(shippingPayerFor(options, "DISLIKED")).toBe("BUYER");
    const form = { ...emptyReturnForm, selected: { i1: 2 } };
    expect(estimatedRefund(form, options)).toBe(4800);
    expect(estimatedRefund({ ...form, type: "EXCHANGE" }, options)).toBe(0);
  });
});

describe("the form on screen", () => {
  it("shows the payer by the brand's rule before a reason, then by the reason", () => {
    const out = html(
      <ReturnFormView
        options={options}
        sending={false}
        error={null}
        onSubmit={() => {}}
      />,
    );
    expect(out).toContain(text(t.payerLine(t.payerBySetting.BRAND_IF_DEFECT)));
    expect(out).toContain(t.submit);
    expect(out).toContain(t.types.RETURN);
    expect(out).toContain(t.types.EXCHANGE);
    for (const reason of Object.values(t.reasons))
      expect(out).toContain(text(reason));
    const defect = html(
      <ReturnFormView
        options={options}
        sending={false}
        error={null}
        onSubmit={() => {}}
        initial={{ ...emptyReturnForm, reason: "DEFECT", selected: { i1: 1 } }}
      />,
    );
    expect(defect).toContain(text(t.payerLine(t.payer.BRAND)));
    expect(defect).toContain(text(t.photosRequired));
    expect(defect).toContain(text(t.refundLine(formatPrice(2400))));
  });

  it("an exchange lists the sizes in stock", () => {
    const out = html(
      <ReturnFormView
        options={options}
        sending={false}
        error={null}
        onSubmit={() => {}}
        initial={{ ...emptyReturnForm, type: "EXCHANGE", selected: { i1: 1 } }}
      />,
    );
    expect(out).toContain(text(t.exchangeTo));
    expect(out).toContain('value="vM"');
  });

  it("a closed order says so and has no submit", () => {
    const out = html(
      <ReturnFormView
        options={{ ...options, open: false }}
        sending={false}
        error={null}
        onSubmit={() => {}}
      />,
    );
    expect(out).toContain(text(t.closed));
    expect(out).not.toContain(t.submit);
  });
});

describe("/returns", () => {
  it("a guest reads the rules and logs in to come back", () => {
    const out = html(<ReturnsGuestView loggedIn={false} enabled />);
    for (const rule of t.rules) expect(out).toContain(text(rule));
    expect(out).toContain(t.guestLogin);
    expect(out).toContain('href="/login?next=%2Freturns"');
  });

  it("«Мої заявки» link each request with its status", () => {
    const out = html(
      <MyRequests
        requests={[{ ...summary, status: "REFUNDED" }]}
        pending={false}
      />,
    );
    expect(out).toContain('href="/returns/r1"');
    expect(out).toContain(t.statuses.REFUNDED);
  });

  it("«Мої заявки» empty: «Заявок ще немає.» as a small card", () => {
    const out = html(<MyRequests requests={[]} pending={false} />);
    expect(out).toMatch(
      new RegExp(
        `<p class="[^"]*_card_[^"]*_emptyCard_[^"]*">${text(t.noRequests)}</p>`,
      ),
    );
  });

  it("the page: the left column, the rules folded at the bottom (phone) and open on the right (laptop)", () => {
    const out = html(
      <ReturnsLayout>
        <MyRequests requests={[]} pending={false} />
      </ReturnsLayout>,
    );
    // Left: the content, then the folded <details> (closed by default).
    expect(out).toMatch(
      /_mainColumn_[^>]*>[\s\S]*my-returns-title[\s\S]*<details class="[^"]*_rulesFolded_[^"]*"><summary/,
    );
    expect(out).not.toContain("<details open");
    // Right: the same rules, open, with a heading and no summary toggle.
    expect(out).toMatch(
      /<aside class="[^"]*_rulesAside_[^"]*" aria-labelledby="returns-rules-title"><h2 id="returns-rules-title"/,
    );
    for (const rule of t.rules) {
      expect(out.split(text(rule)).length - 1).toBe(2);
    }
    const css = readFileSync("src/features/returns/Returns.module.css", "utf8");
    expect(css).toMatch(/\.pageWide \{\s*width: 100%;/);
    expect(css).toMatch(
      /@media \(min-width: 1024px\) \{\s*\.columns \{\s*display: grid;\s*grid-template-columns: minmax\(0, 3fr\) minmax\(0, 2fr\);/,
    );
    expect(css).toMatch(/\.card\.rulesFolded \{\s*display: none;/);
    expect(css).toMatch(/\.card\.rulesAside \{\s*display: none;/);
    expect(readFileSync("src/shared/Layout.tsx", "utf8")).toContain(
      'pathname === "/returns" ||',
    );
    expect(css).toMatch(/\.rulesAside,\s*\.sticky \{\s*position: sticky;/);
    expect(css).toMatch(
      /\.card \{[^}]*border: var\(--border-width\) solid\s*var\(--returns-line, var\(--color-cream-border\)\);\s*border-radius: var\(--radius-lg\);/,
    );
  });

  it("«Мої замовлення» lead straight to the form of the order", () => {
    expect(returnFormPath("bo1")).toBe("/returns?order=bo1");
    const one = html(
      <ReturnLinks
        parts={[
          {
            brandOrderId: "bo1",
            orderNumber: "FL-1001",
            brandName: "Lileya",
            deliveredAt: "2026-12-10T10:00:00Z",
            deadline: "2026-12-24T10:00:00Z",
            returnableQuantity: 1,
          },
        ]}
      />,
    );
    expect(one).toContain('href="/returns?order=bo1"');
    expect(one).toContain(t.orderAction);
    expect(html(<ReturnLinks parts={[]} />)).toBe("");
  });
});

describe("/returns/:id", () => {
  it("the timeline: green steps done, empty ones ahead", () => {
    const steps = timelineSteps(details);
    expect(steps.map((s) => [s.status, s.done])).toEqual([
      ["REQUESTED", true],
      ["APPROVED", true],
      ["SHIPPED_BACK", false],
      ["RECEIVED", false],
      ["REFUNDED", false],
      ["CLOSED", false],
    ]);
    expect(steps.filter((s) => s.current).map((s) => s.status)).toEqual([
      "APPROVED",
    ]);
    const exchange = timelineSteps({ ...details, type: "EXCHANGE" });
    expect(exchange.map((s) => s.status)).toContain("EXCHANGE_SHIPPED");
    expect(
      timelineSteps({ ...details, status: "REJECTED", history: [] }).map(
        (s) => s.status,
      ),
    ).toEqual(["REQUESTED"]);
  });

  it("what the buyer can do by the state", () => {
    expect(buyerActions("REQUESTED")).toEqual({
      cancel: true,
      shipBack: false,
      dispute: false,
    });
    expect(buyerActions("APPROVED")).toEqual({
      cancel: true,
      shipBack: true,
      dispute: false,
    });
    expect(buyerActions("REJECTED")).toEqual({
      cancel: false,
      shipBack: false,
      dispute: true,
    });
    expect(buyerActions("SHIPPED_BACK")).toEqual({
      cancel: false,
      shipBack: false,
      dispute: false,
    });
  });

  it("approved: the brand's branch, the payer, the TTN field and «Скасувати»", () => {
    const withAddress = html(
      <ReturnDetailsView
        details={{
          ...details,
          returnAddress: {
            recipient: "ФОП Коваль",
            phone: "+380671234567",
            city: "Київ",
            warehouse: "Відділення №12",
          },
        }}
        pending={false}
        error={null}
        onAction={() => {}}
      />,
    );
    expect(withAddress).toContain(t.addressTitle);
    expect(withAddress).toContain("Відділення №12");
    expect(withAddress).toContain('href="tel:+380671234567"');
    expect(withAddress).toContain(text(t.payerLine(t.payer.BUYER)));
    expect(withAddress).toContain(t.ttnLabel);
    expect(withAddress).toContain(t.cancel);
    expect(withAddress).toContain('aria-current="step"');
    const without = html(
      <ReturnDetailsView
        details={details}
        pending={false}
        error={null}
        onAction={() => {}}
      />,
    );
    expect(without).toContain(text(t.addressMissing));
  });

  it("rejected: the reason and «Оскаржити», no cancel", () => {
    const out = html(
      <ReturnDetailsView
        details={{
          ...details,
          status: "REJECTED",
          rejectReason: "Сліди носіння",
        }}
        pending={false}
        error={null}
        onAction={() => {}}
      />,
    );
    expect(out).toContain(text(t.rejectReason("Сліди носіння")));
    expect(out).toContain(t.dispute);
    expect(out).not.toContain(t.ttnLabel);
    expect(out).not.toContain(`>${t.cancel}<`);
  });
});

describe("the brand cabinet", () => {
  it("buttons by the state, the payment method and the type", () => {
    expect(brandButtons(summary)).toEqual(["approve", "reject"]);
    const ret = { ...summary, type: "RETURN" as const };
    expect(brandButtons({ ...ret, status: "SHIPPED_BACK" })).toEqual([
      "receiveRefund",
    ]);
    expect(
      brandButtons({ ...ret, status: "SHIPPED_BACK", paymentMethod: "COD" }),
    ).toEqual(["receive"]);
    expect(
      brandButtons({ ...ret, status: "RECEIVED", paymentMethod: "COD" }),
    ).toEqual(["markRefunded"]);
    expect(brandButtons({ ...ret, status: "RECEIVED" })).toEqual([]);
    expect(brandButtons({ ...summary, status: "RECEIVED" })).toEqual([
      "shipExchange",
    ]);
    expect(brandButtons({ ...ret, status: "REFUND_FAILED" })).toEqual([
      "retry",
    ]);
    expect(brandButtons({ ...ret, status: "CLOSED" })).toEqual([]);
  });

  it("the badge counts the new requests; a line shows size → new size", () => {
    expect(
      newRequestsCount([
        summary,
        { ...summary, id: "r2", status: "APPROVED" },
        { ...summary, id: "r3" },
      ]),
    ).toBe(2);
    expect(brandReturnsTexts.navLabel(2)).toContain("2");
    expect(lineLabel(summary.items[0]!)).toBe("Сукня · S → M × 1");
  });

  it("a card: «Річ отримано → повернути N ₴» for a card return on its way back", () => {
    const out = html(
      <BrandReturnCardView
        request={{
          ...summary,
          type: "RETURN",
          status: "SHIPPED_BACK",
          refundAmountUah: 2400,
          items: [{ productName: "Сукня", size: "S", quantity: 1 }],
        }}
        busy={false}
        error={null}
        onAction={() => {}}
      />,
    );
    expect(out).toContain(
      text(brandReturnsTexts.receiveRefund(formatPrice(2400))),
    );
    expect(out).toContain(t.statuses.SHIPPED_BACK);
    const failed = html(
      <BrandReturnCardView
        request={{ ...summary, type: "RETURN", status: "REFUND_FAILED" }}
        busy={false}
        error={null}
        onAction={() => {}}
      />,
    );
    expect(failed).toContain(brandReturnsTexts.retry);
    expect(failed).toContain(text(brandReturnsTexts.refundFailed));
    const exchange = html(
      <BrandReturnCardView
        request={{ ...summary, status: "RECEIVED" }}
        busy={false}
        error={null}
        onAction={() => {}}
      />,
    );
    expect(exchange).toContain(brandReturnsTexts.shipExchange);
    expect(exchange).toContain(text(brandReturnsTexts.exchangeTtn));
  });

  it("the settings: three payers and the address, all four fields or none", () => {
    const out = html(
      <ReturnSettingsView
        settings={{
          returnShippingPayer: "BRAND",
          shippingPayerByReason: options.shippingPayerByReason,
        }}
        saving={false}
        saved={false}
        error={null}
        onSave={() => {}}
      />,
    );
    for (const label of Object.values(brandReturnsTexts.payerOptions))
      expect(out).toContain(text(label));
    const brandInput = /<input[^>]*value="BRAND"[^>]*>/.exec(out)?.[0] ?? "";
    expect(brandInput).toContain('checked=""');
    expect(/<input[^>]*value="BUYER"[^>]*>/.exec(out)?.[0]).not.toContain(
      'checked=""',
    );
    expect(out).toContain(brandReturnsTexts.warehouse);
    expect(
      addressOf({ recipient: "", phone: "", city: "", warehouse: "" }),
    ).toBeNull();
    expect(
      addressOf({ recipient: "Ліля", phone: "", city: "Київ", warehouse: "" }),
    ).toBe("incomplete");
    expect(
      addressOf({
        recipient: " Ліля ",
        phone: "0671234567",
        city: "Київ",
        warehouse: "№1",
      }),
    ).toEqual({
      recipient: "Ліля",
      phone: "0671234567",
      city: "Київ",
      warehouse: "№1",
    });
  });
});

describe("the administrator", () => {
  it("tabs: all, disputes, failed refunds; anything else is all", () => {
    expect(adminTabOf(null)).toBe("ALL");
    expect(adminTabOf("DISPUTE")).toBe("DISPUTE");
    expect(adminTabOf("REFUND_FAILED")).toBe("REFUND_FAILED");
    expect(adminTabOf("CLOSED")).toBe("ALL");
  });

  it("a dispute: «На користь покупця» or «На користь бренду» with a comment", () => {
    const out = html(
      <AdminReturnView
        details={{
          ...details,
          status: "DISPUTE",
          rejectReason: "Сліди носіння",
          disputeComment: "Бирки на місці",
        }}
        busy={false}
        error={null}
        onResolve={() => {}}
      />,
    );
    expect(out).toContain(text(adminTexts.forBuyer));
    expect(out).toContain(text(adminTexts.forBrand));
    expect(out).toContain(text(adminTexts.decisionComment));
    expect(out).toContain(text(adminTexts.disputeComment("Бирки на місці")));
    const approved = html(
      <AdminReturnView
        details={details}
        busy={false}
        error={null}
        onResolve={() => {}}
      />,
    );
    expect(approved).not.toContain(text(adminTexts.forBuyer));
  });
});
