import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type {
  AppConfig,
  BuyerMe,
  Cart,
  DeliveryProfile,
} from "../../api/types";
import { appConfigQueryKey } from "../../shared/appConfig";
import { buyerMeQueryKey } from "../../shared/buyerSession";
import { cartQueryKey } from "../../shared/cart/cartApi";
import { deliveryValuesOf } from "../../shared/delivery/deliveryForm";
import { deliveryProfileQueryKey } from "../../shared/delivery/deliveryProfileApi";
import { sessionQueryKey } from "../../shared/session";
import { saveDeliveryAfterOrder } from "./api";
import { CheckoutPage } from "./CheckoutPage";
import { shouldSaveProfile } from "./checkoutForm";

// «Дані для доставки» on /checkout: put in for a logged-in buyer, saved after the order.

const cart: Cart = {
  groups: [
    {
      brandName: "Lileya",
      subtotalUah: 2400,
      items: [
        {
          variantId: "v1",
          productId: "p1",
          name: "Сукня",
          brandName: "Lileya",
          photoUrl: null,
          productUrl: "https://brand.example/p",
          size: "M",
          color: "",
          priceUah: 2400,
          quantity: 1,
          lineTotalUah: 2400,
          available: true,
        },
      ],
    },
  ],
  totalUah: 2400,
  itemCount: 1,
  readyForCheckout: true,
};

const buyer: BuyerMe = {
  id: "b1",
  name: "Соня Петренко",
  email: "sofia@mail.com",
  phone: "+380500000000",
  birthDate: null,
  createdAt: "2026-11-30T10:00:00Z",
};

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

function renderCheckout(saved: DeliveryProfile | null | "guest"): string {
  const client = new QueryClient();
  const config: AppConfig = { checkoutEnabled: true };
  client.setQueryData(appConfigQueryKey, config);
  client.setQueryData(cartQueryKey, cart);
  if (saved === "guest") {
    client.setQueryData(sessionQueryKey, { accountType: null, email: null });
  } else {
    client.setQueryData(sessionQueryKey, {
      accountType: "BUYER",
      email: buyer.email,
    });
    client.setQueryData(buyerMeQueryKey, buyer);
    client.setQueryData(deliveryProfileQueryKey(buyer.id), saved);
  }
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/checkout"]}>
        <CheckoutPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const inputValue = (html: string, autoComplete: string) =>
  new RegExp(`autoComplete="${autoComplete}"[^>]*value="([^"]*)"`).exec(
    html,
  )?.[1] ??
  new RegExp(
    `<input[^>]*value="([^"]*)"[^>]*autoComplete="${autoComplete}"`,
  ).exec(html)?.[1];

describe("/checkout with «Дані для доставки»", () => {
  it("the saved profile is put in on top of the account's name and phone; the email is the account's", () => {
    const html = renderCheckout(profile);
    expect(inputValue(html, "given-name")).toBe("Софія");
    expect(inputValue(html, "family-name")).toBe("Шевченко");
    expect(inputValue(html, "tel")).toBe("+380 67 123 45 67");
    expect(inputValue(html, "email")).toBe("sofia@mail.com");
  });

  it("no profile yet: the account's name and phone, as before", () => {
    const html = renderCheckout(null);
    expect(inputValue(html, "given-name")).toBe("Соня");
    expect(inputValue(html, "family-name")).toBe("Петренко");
    expect(inputValue(html, "tel")).toBe("+380 50 000 00 00");
  });

  it("a guest: nothing put in", () => {
    const html = renderCheckout("guest");
    expect(inputValue(html, "given-name")).toBe("");
    expect(inputValue(html, "tel")).toBe("+380");
  });

  it("«Зберегти ці дані…»: on by default without a profile, off with one, never for a guest; the buyer's choice wins", () => {
    expect(shouldSaveProfile(true, null, null)).toBe(true);
    expect(shouldSaveProfile(true, null, profile)).toBe(false);
    expect(shouldSaveProfile(true, null, undefined)).toBe(false);
    expect(shouldSaveProfile(false, null, null)).toBe(false);
    expect(shouldSaveProfile(false, true, null)).toBe(false);
    expect(shouldSaveProfile(true, false, null)).toBe(false);
    expect(shouldSaveProfile(true, true, profile)).toBe(true);
  });
});

describe("saveDeliveryAfterOrder", () => {
  const values = { ...deliveryValuesOf(profile), firstName: " Софія " };

  it("on: the order's recipient and delivery are saved, normalized", async () => {
    const put = vi.fn().mockResolvedValue(profile);
    await expect(saveDeliveryAfterOrder(values, true, put)).resolves.toBe(
      profile,
    );
    expect(put).toHaveBeenCalledWith({
      firstName: "Софія",
      lastName: "Шевченко",
      phone: "+380671234567",
      deliveryMethod: "NP_WAREHOUSE",
      cityRef: "mock-kyiv",
      cityName: "Київ",
      warehouseRef: "mock-kyiv-12",
      warehouseName: "Відділення №12",
      address: null,
    });
  });

  it("off: nothing is sent", async () => {
    const put = vi.fn();
    await expect(saveDeliveryAfterOrder(values, false, put)).resolves.toBe(
      null,
    );
    expect(put).not.toHaveBeenCalled();
  });

  it("a failed save never stops the way to the payment", async () => {
    const put = vi.fn().mockRejectedValue(new Error("offline"));
    await expect(saveDeliveryAfterOrder(values, true, put)).resolves.toBe(null);
  });
});
