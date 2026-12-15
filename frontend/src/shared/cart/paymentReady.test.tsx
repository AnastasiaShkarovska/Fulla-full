import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { AppConfig, PublicVariants } from "../../api/types";
import { PaymentStep } from "../../features/checkout/CheckoutPage";
import { EMPTY_CHECKOUT } from "../../features/checkout/checkoutForm";
import { appConfigQueryKey } from "../appConfig";
import { cartTexts, checkoutTexts } from "../messages";
import { AddToCart } from "./AddToCart";
import { quickCartStep } from "./QuickCart";

function renderCard(variants: PublicVariants): string {
  const client = new QueryClient();
  const config: AppConfig = { checkoutEnabled: true };
  client.setQueryData(appConfigQueryKey, config);
  client.setQueryData(["variants", "p1"], variants);
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AddToCart productId="p1" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const variants: PublicVariants = {
  productId: "p1",
  purchasable: true,
  variants: [{ id: "v1", size: "M", color: "", available: true }],
};

// ADR-0033: a brand without verified keys and without COD is not sold on FULLA.
describe("a brand that has not set up payments", () => {
  it("shows «В кошик» disabled with the reason", () => {
    const html = renderCard({ ...variants, paymentReady: false });
    expect(html).toMatch(
      /<button[^>]*disabled=""[^>]*data-payment-ready="false"/,
    );
    expect(html).toContain(cartTexts.paymentNotReady);
  });

  it("a brand that can be paid keeps «В кошик» as before", () => {
    const html = renderCard({ ...variants, paymentReady: true });
    expect(html).toContain('data-payment-ready="true"');
    expect(html).not.toContain(cartTexts.paymentNotReady);
  });

  it("a double tap in the feed explains it too", () => {
    expect(quickCartStep(true, { ...variants, paymentReady: false })).toEqual({
      kind: "paymentNotReady",
    });
    expect(quickCartStep(true, variants)).toEqual({
      kind: "add",
      variantId: "v1",
    });
  });
});

describe("the payment step of /checkout", () => {
  it("disables a method one of the brands does not accept", () => {
    const html = renderToString(
      <PaymentStep
        values={{ ...EMPTY_CHECKOUT, paymentMethod: "COD" }}
        update={() => {}}
        methods={["COD"]}
      />,
    );
    expect(html).toMatch(/<input type="radio"[^>]*disabled=""/);
    expect(html).toContain(checkoutTexts.payUnavailable);
  });

  it("says a card order of several brands is paid brand by brand", () => {
    const html = renderToString(
      <PaymentStep
        values={EMPTY_CHECKOUT}
        update={() => {}}
        methods={["CARD", "COD"]}
        brandCount={2}
      />,
    );
    expect(html).toContain(checkoutTexts.splitPayments(2));
  });
});
