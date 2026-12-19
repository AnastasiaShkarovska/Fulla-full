import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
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
import { checkoutTexts as t } from "../../shared/messages";
import { sessionQueryKey } from "../../shared/session";
import { CheckoutPage, Step } from "./CheckoutPage";
import { EMPTY_CHECKOUT, type CheckoutValues } from "./checkoutForm";
import {
  advanceStep,
  allErrors,
  initialSteps,
  openStepsWithErrors,
  stepDone,
  toggleStep,
} from "./checkoutSteps";

// /checkout: every step opens and closes by its header; «Далі» moves on; a submit opens the
// closed steps with errors; closing never loses what was typed.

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
  name: "Анастасія Шкаровська",
  email: "name@mail.com",
  phone: null,
  birthDate: null,
  createdAt: "2026-11-30T10:00:00Z",
};

const profile: DeliveryProfile = {
  firstName: "Анастасія",
  lastName: "Шкаровська",
  phone: "+380671234567",
  deliveryMethod: "NP_WAREHOUSE",
  cityRef: "mock-kyiv",
  cityName: "Київ",
  warehouseRef: "mock-kyiv-12",
  warehouseName: "Відділення №12",
  address: null,
  updatedAt: "2026-12-07T10:00:00Z",
};

const filled: CheckoutValues = {
  ...EMPTY_CHECKOUT,
  ...deliveryValuesOf(profile),
  email: "name@mail.com",
};

function renderCheckout(withProfile: boolean): string {
  const client = new QueryClient();
  const config: AppConfig = { checkoutEnabled: true };
  client.setQueryData(appConfigQueryKey, config);
  client.setQueryData(cartQueryKey, cart);
  if (withProfile) {
    client.setQueryData(sessionQueryKey, {
      accountType: "BUYER",
      email: buyer.email,
    });
    client.setQueryData(buyerMeQueryKey, buyer);
    client.setQueryData(deliveryProfileQueryKey(buyer.id), profile);
  } else {
    client.setQueryData(sessionQueryKey, { accountType: null, email: null });
  }
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/checkout"]}>
        <CheckoutPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The markup of the step card `index` (data-step), up to the next card. */
function card(html: string, index: number): string {
  const start = html.indexOf(`data-step="${index}"`);
  const end = html.indexOf(`data-step="${index + 1}"`, start);
  return html.slice(start, end === -1 ? undefined : end);
}

type AnyProps = Record<string, unknown> & { children?: ReactNode };

function findToggle(node: ReactNode): ReactElement<AnyProps> | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findToggle(child);
      if (found) return found;
    }
    return undefined;
  }
  if (!isValidElement<AnyProps>(node)) return undefined;
  if (node.type === "button" && "data-step-toggle" in node.props) return node;
  return findToggle(node.props.children);
}

describe("/checkout: steps open and close by their header", () => {
  it("at the start only the first empty step is open; the header is a button with aria-expanded / aria-controls", () => {
    const html = renderCheckout(false);
    expect(card(html, 0)).toMatch(
      /<button type="button" class="[^"]*_stepToggle_[^"]*" aria-expanded="true" aria-controls="([^"]+)" data-step-toggle="">/,
    );
    for (const index of [1, 2, 3]) {
      expect(card(html, index)).toContain('aria-expanded="false"');
      expect(card(html, index)).toMatch(/data-open="false" inert=""/);
    }
    expect(card(html, 0)).toMatch(/data-open="true"/);
    expect(card(html, 0)).not.toContain('inert=""');
    // aria-controls names the body.
    const controls = /aria-controls="([^"]+)"/.exec(card(html, 0))?.[1];
    expect(card(html, 0)).toContain(`id="${controls}"`);
  });

  it("the header: the number, the name and a thin chevron, within the h2", () => {
    const html = card(renderCheckout(false), 1);
    expect(html).toMatch(
      new RegExp(
        `<h2[^>]*><button[^>]*><span class="[^"]*_stepNumber_[^"]*" aria-hidden="true">2</span><span class="[^"]*_stepName_[^"]*">${t.stepDelivery}</span><svg class="[^"]*_chevronIcon_`,
      ),
    );
  });

  it("a click on the header calls the toggle with its step; open and closed again", () => {
    const onToggle = vi.fn();
    // Step uses hooks: its tree is taken inside a render.
    let tree: ReactNode = null;
    function Capture() {
      tree = Step({
        index: 2,
        open: false,
        done: false,
        onToggle,
        summary: null,
        children: null,
      });
      return null;
    }
    renderToString(<Capture />);
    (findToggle(tree)?.props.onClick as () => void)();
    expect(onToggle).toHaveBeenCalledWith(2);

    let state = initialSteps(EMPTY_CHECKOUT);
    expect([...state.open]).toEqual([0]);
    state = toggleStep(state, 2);
    expect([...state.open].sort()).toEqual([0, 2]); // several open at once
    state = toggleStep(state, 0);
    expect([...state.open]).toEqual([2]);
    state = toggleStep(state, 2);
    expect(state.open.size).toBe(0);

    const render = (open: boolean) =>
      renderToString(
        <Step
          index={2}
          open={open}
          done={false}
          onToggle={() => {}}
          summary={null}
        >
          <input defaultValue="x" />
        </Step>,
      );
    expect(render(true)).toContain('aria-expanded="true"');
    expect(render(false)).toContain('aria-expanded="false"');
  });

  it("«Далі» closes its step and opens the next one", () => {
    const state = advanceStep(initialSteps(EMPTY_CHECKOUT), 0);
    expect([...state.open]).toEqual([1]);
    const again = advanceStep(toggleStep(state, 2), 1);
    expect([...again.open].sort()).toEqual([2]);
  });

  it("a submit opens every closed step with an error (the open ones stay)", () => {
    const errors = allErrors({ ...filled, firstName: "", acceptTerms: false });
    expect(errors).toEqual({
      firstName: "CHECKOUT_NAME_INVALID",
      acceptTerms: "TERMS_NOT_ACCEPTED",
    });
    const state = openStepsWithErrors(
      { open: new Set([3]), seen: new Set([2, 3]) },
      errors,
    );
    expect([...state.open].sort()).toEqual([0, 3]);
    expect(
      openStepsWithErrors(
        { open: new Set([3]), seen: new Set([3]) },
        { cityRef: "DELIVERY_INVALID" },
      ).open.has(1),
    ).toBe(true);
  });

  it("a filled, closed step: ✓, its summary in grey; the payment counts once looked at", () => {
    expect(stepDone(0, filled, initialSteps(filled))).toBe(true);
    expect(stepDone(0, EMPTY_CHECKOUT, initialSteps(EMPTY_CHECKOUT))).toBe(
      false,
    );
    expect(stepDone(2, filled, { open: new Set(), seen: new Set() })).toBe(
      false,
    );
    expect(
      stepDone(2, filled, { open: new Set([3]), seen: new Set([2]) }),
    ).toBe(true);
    expect(stepDone(3, filled, initialSteps(filled))).toBe(false);

    const html = renderCheckout(true);
    // Contacts and delivery are filled from the profile: the payment opens first.
    expect(card(html, 2)).toContain('aria-expanded="true"');
    expect(card(html, 0)).toMatch(
      /_stepNumber_[^"]*" data-done="" aria-hidden="true">✓<\/span>/,
    );
    expect(card(html, 0)).toContain(
      `<p class="${/class="([^"]*_muted_[^"]*)"/.exec(card(html, 0))?.[1]}">Анастасія Шкаровська · +380 67 123 45 67 · name@mail.com</p>`,
    );
    expect(card(html, 1)).toContain(">Нова Пошта, відділення №12, Київ</p>");
  });

  it("closing loses nothing: the fields stay with their values, only inert", () => {
    const contacts = card(renderCheckout(true), 0);
    expect(contacts).toMatch(/data-open="false" inert=""/);
    expect(contacts).toMatch(/value="Анастасія"/);
    expect(contacts).toMatch(/value="Шкаровська"/);
    expect(contacts).toMatch(/value="\+380 67 123 45 67"/);
    expect(contacts).toMatch(/value="name@mail.com"/);
  });
});

describe("/checkout: the step animation", () => {
  const css = readFileSync(
    "src/features/checkout/CheckoutPage.module.css",
    "utf8",
  );
  const rule = (selector: string) =>
    new RegExp(
      `(?:^|\\n)${selector.replace(/[.[\]"=]/g, "\\$&")}[^{]*\\{([^}]*)\\}`,
    ).exec(css)?.[1] ?? "";

  it("the height 0fr → 1fr in 200ms, the chevron turned 180°, none with reduced motion", () => {
    expect(rule(".stepBody")).toContain("grid-template-rows: 0fr;");
    expect(rule(".stepBody")).toContain("transition: grid-template-rows 200ms");
    expect(rule('.stepBody[data-open="true"]')).toContain(
      "grid-template-rows: 1fr;",
    );
    expect(rule(".stepInner")).toContain("min-height: 0;");
    // Nothing of a closed step peeks out: the clipped box has no padding of its own.
    expect(rule(".stepInner")).not.toMatch(/padding/);
    expect(rule(".stepContent")).toContain("padding-top: var(--space-2);");
    expect(rule('.stepToggle[aria-expanded="true"] .chevronIcon')).toContain(
      "transform: rotate(180deg);",
    );
    expect(rule(".chevronIcon")).toContain("transition: transform 200ms");
    expect(
      css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)")),
    ).toMatch(/\.chevronIcon,\s*\.stepBody \{\s*transition: none;/);
    expect(rule(".stepToggle:focus-visible")).toContain("outline:");
  });
});
