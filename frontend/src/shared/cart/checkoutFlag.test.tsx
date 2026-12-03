import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { AppConfig, PublicVariants } from "../../api/types";
import { CartPage } from "../../features/cart/CartPage";
import { BrandOrdersNavLink } from "../../features/orders/BrandOrdersPage";
import { appConfigQueryKey } from "../appConfig";
import { CartIconLink } from "../BuyerHeader";
import { AddToCart } from "./AddToCart";

/** A page as the app renders it, with the backend's /api/config already answered. */
function render(node: ReactNode, config: AppConfig | null): string {
  const client = new QueryClient();
  if (config !== null) client.setQueryData(appConfigQueryKey, config);
  const variants: PublicVariants = {
    productId: "p1",
    purchasable: true,
    variants: [{ id: "v1", size: "M", color: "", available: true }],
  };
  client.setQueryData(["variants", "p1"], variants);
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}

// ADR-0029: with fulla.checkout.enabled=false the site is exactly as before.
describe("checkout flag off", () => {
  const off: AppConfig = { checkoutEnabled: false };

  it("shows no «В кошик» on cards", () => {
    expect(render(<AddToCart productId="p1" />, off)).toBe("");
  });

  it("shows no cart in the header", () => {
    expect(render(<CartIconLink active={false} />, off)).toBe("");
  });

  it("shows no «Замовлення» in the brand cabinet", () => {
    expect(render(<BrandOrdersNavLink />, off)).toBe("");
  });

  it("answers /cart with «Сторінку не знайдено»", () => {
    expect(render(<CartPage />, off)).toContain("Сторінку не знайдено");
  });

  it("treats a config still loading as off", () => {
    expect(render(<AddToCart productId="p1" />, null)).toBe("");
    expect(render(<CartIconLink active={false} />, null)).toBe("");
  });

  it("renders nothing outside the QueryClientProvider", () => {
    expect(renderToString(<AddToCart productId="p1" />)).toBe("");
  });
});

describe("checkout flag on", () => {
  const on: AppConfig = { checkoutEnabled: true };

  it("shows «В кошик» and the header cart", () => {
    expect(render(<AddToCart productId="p1" />, on)).toContain("В кошик");
    expect(render(<CartIconLink active={false} />, on)).toContain("/cart");
  });
});
