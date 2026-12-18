import type { Page, Route } from "@playwright/test";

/**
 * Returns and exchanges (ADR-0034) in the mobile audit: the answers of their API are fixed here
 * (page.route), so the pages are checked with full, long data whatever the local database holds
 * and whichever backend the dev server runs. Only the layout is audited; the API itself is
 * covered by the backend tests (ReturnsFlowTest, ReturnsAccessTest).
 */

export type ReturnsMock = "buyer" | "brand" | "admin";

const LONG_NAME =
  "Лляна сукня-сорочка максі з поясом і довгими рукавами «Полтавські луки»";
const LONG_BRAND = "Майстерня українського одягу «Вишиванкова Полтавщина»";

const summary = (id: string, status: string, type: string) => ({
  id,
  status,
  type,
  reason: "WRONG_SIZE",
  orderNumber: "FL-20261218-0042",
  brandName: LONG_BRAND,
  itemsCount: 2,
  refundAmountUah: 12400,
  paymentMethod: "CARD",
  items: [
    {
      productName: LONG_NAME,
      size: "XS",
      color: "молочний",
      quantity: 1,
      ...(type === "EXCHANGE"
        ? { exchangeSize: "M", exchangeColor: "оливковий" }
        : {}),
    },
    { productName: "Пальто", size: "S", color: null, quantity: 1 },
  ],
  createdAt: "2026-12-15T10:00:00Z",
  updatedAt: "2026-12-16T10:00:00Z",
});

const SUMMARIES = [
  summary("r-e2e", "APPROVED", "RETURN"),
  summary("r-e2e-2", "REQUESTED", "EXCHANGE"),
  summary("r-e2e-3", "SHIPPED_BACK", "RETURN"),
  summary("r-e2e-4", "REFUND_FAILED", "RETURN"),
  { ...summary("r-e2e-5", "RECEIVED", "EXCHANGE") },
  summary("r-e2e-6", "DISPUTE", "RETURN"),
];

const DETAILS = {
  ...summary("r-e2e", "APPROVED", "RETURN"),
  comment:
    "Розмір замалий у плечах, хоча за таблицею мав підійти. Бирки на місці, не прала.",
  shippingPayer: "BUYER",
  brandOrderId: "bo-e2e",
  deliveredAt: "2026-12-12T10:00:00Z",
  rejectReason: "На речі сліди носіння й немає бирки",
  disputeComment: "Бирка в пакеті, сліди — це складки від упаковки",
  returnAddress: {
    recipient: "ФОП Коваленко-Підгірна Ліліана Олександрівна",
    phone: "+380671234567",
    city: "Кропивницький",
    warehouse:
      "Відділення №128 (до 30 кг): вул. Велика Перспективна, 48/1, ТРЦ «Космос», 2 поверх",
  },
  items: [
    {
      orderItemId: "i1",
      productName: LONG_NAME,
      size: "XS",
      color: "молочний",
      photoUrl: null,
      unitPriceUah: 6200,
      quantity: 2,
    },
  ],
  photos: [],
  history: [
    { to: "REQUESTED", actor: "BUYER", at: "2026-12-15T10:00:00Z" },
    {
      from: "REQUESTED",
      to: "APPROVED",
      actor: "BRAND",
      note: null,
      at: "2026-12-16T10:00:00Z",
    },
  ],
  refunds: [
    {
      amountUah: 12400,
      result: "FAILED",
      response:
        '{"result":"error","err_code":"err_payment","err_description":"Платіж не знайдено або вже повернено повністю"}',
      at: "2026-12-16T11:00:00Z",
    },
  ],
};

const OPTIONS = {
  brandOrderId: "bo-e2e",
  orderNumber: "FL-20261218-0042",
  brandName: LONG_BRAND,
  deliveredAt: "2026-12-12T10:00:00Z",
  deadline: "2026-12-26T10:00:00Z",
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
      productName: LONG_NAME,
      size: "XS",
      color: "молочний",
      photoUrl: null,
      unitPriceUah: 6200,
      quantity: 3,
      returnableQuantity: 3,
      exchangeOptions: [
        { variantId: "v1", size: "S", color: "молочний", stock: 2 },
        { variantId: "v2", size: "M", color: "оливковий", stock: 7 },
        { variantId: "v3", size: "L", color: "шоколадний", stock: null },
      ],
    },
  ],
};

const ELIGIBLE = [
  {
    brandOrderId: "bo-e2e",
    orderNumber: "FL-20261218-0042",
    brandName: LONG_BRAND,
    deliveredAt: "2026-12-12T10:00:00Z",
    deadline: "2026-12-26T10:00:00Z",
    returnableQuantity: 3,
  },
];

const SETTINGS = {
  returnShippingPayer: "BRAND_IF_DEFECT",
  shippingPayerByReason: OPTIONS.shippingPayerByReason,
  returnAddress: DETAILS.returnAddress,
};

function json(route: Route, body: unknown) {
  return route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}

/** Answers the returns API of one side; everything else goes to the dev server. */
export async function mockReturns(page: Page, side: ReturnsMock) {
  if (side === "buyer") {
    await page.route(/\/api\/returns(\?|\/|$)/, (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/returns") return json(route, SUMMARIES);
      if (url.pathname === "/api/returns/eligible")
        return json(route, ELIGIBLE);
      if (url.pathname === "/api/returns/options") return json(route, OPTIONS);
      return json(route, DETAILS);
    });
  }
  if (side === "brand") {
    await page.route(/\/api\/cabinet\/returns/, (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/cabinet/returns")
        return json(route, SUMMARIES);
      if (url.pathname === "/api/cabinet/returns/settings")
        return json(route, SETTINGS);
      return json(route, DETAILS);
    });
  }
  if (side === "admin") {
    await page.route(/\/api\/session$/, (route) =>
      json(route, { accountType: "ADMIN", email: "admin@fulla.example" }),
    );
    await page.route(/\/api\/admin\/returns/, (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/admin/returns") return json(route, SUMMARIES);
      return json(route, { ...DETAILS, status: "DISPUTE" });
    });
  }
}
