import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api/client";
import {
  getDeliveryProfile,
  putDeliveryProfile,
} from "../../shared/delivery/deliveryProfileApi";
import type { BuyerMe, DeliveryProfile } from "../../api/types";
import { deliveryValuesOf } from "../../shared/delivery/deliveryForm";
import {
  buyerProfileTexts,
  checkoutTexts,
  deliveryProfileTexts as t,
  messages,
} from "../../shared/messages";
import { AccountView } from "./AccountPage";
import {
  DeliveryProfileEditor,
  DeliveryProfileSection,
} from "./DeliveryProfileBlock";

// «Дані для доставки» on /account: empty, filled, edited.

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

const buyer: BuyerMe = {
  id: "b1",
  name: "Софія",
  email: "sofia@mail.com",
  phone: null,
  birthDate: null,
  createdAt: "2026-11-30T10:00:00Z",
};

function html(node: ReactNode): string {
  return renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}

type AnyProps = Record<string, unknown> & { children?: ReactNode };

/** The first <button> whose text contains `text` (a function component is not entered). */
function findButton(
  node: ReactNode,
  text: string,
): ReactElement<AnyProps> | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findButton(child, text);
      if (found) return found;
    }
    return undefined;
  }
  if (!isValidElement<AnyProps>(node)) return undefined;
  if (node.type === "button" && textOf(node.props.children).includes(text)) {
    return node;
  }
  return findButton(node.props.children, text);
}

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return `${node}`;
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<AnyProps>(node)) return textOf(node.props.children);
  return "";
}

const editorProps = {
  values: deliveryValuesOf(profile),
  errors: {},
  formError: null,
  saving: false,
  update: () => {},
  onSave: () => {},
  onCancel: () => {},
};

describe("«Дані для доставки» on /account", () => {
  it("nothing saved: the hint and «Заповнити», styled like «Редагувати»", () => {
    const out = html(
      <DeliveryProfileSection profile={null} onEdit={() => {}} />,
    );
    expect(out).toContain(`>${t.title}</h2>`);
    expect(out).toContain(t.empty);
    expect(out).toMatch(
      new RegExp(
        `<button type="button" class="[^"]*_edit_[^"]*">${t.fill}</button>`,
      ),
    );
    expect(out).not.toContain(t.recipientLabel);
  });

  it("«Заповнити» and «Редагувати» open the form", () => {
    const onEdit = vi.fn();
    const empty = DeliveryProfileSection({ profile: null, onEdit });
    (findButton(empty, t.fill)?.props.onClick as () => void)();
    const filled = DeliveryProfileSection({ profile, onEdit });
    (findButton(filled, t.edit)?.props.onClick as () => void)();
    expect(onEdit).toHaveBeenCalledTimes(2);
  });

  it("saved: like «Особисті дані», a muted label and the value under it, and «✎ Редагувати» on the title row", () => {
    const out = html(
      <DeliveryProfileSection profile={profile} onEdit={() => {}} />,
    );
    expect(out).toContain(
      `<dt>${t.recipientLabel}</dt><dd>Софія Шевченко</dd>`,
    );
    expect(out).toContain(`<dt>${t.phoneLabel}</dt><dd>+380 67 123 45 67</dd>`);
    expect(out).toContain(
      `<dt>${t.deliveryLabel}</dt><dd>Нова Пошта, відділення №12, Київ</dd>`,
    );
    expect(out).toMatch(/<dl class="[^"]*_personal_/);
    expect(out).toMatch(
      new RegExp(
        `<h2 id="account-delivery"[^>]*>${t.title}</h2><button type="button" class="[^"]*_editLink_[^"]*" title="${t.edit}">`,
      ),
    );
    expect(out).not.toContain(t.empty);
  });

  it("loading: nothing yet", () => {
    expect(
      html(<DeliveryProfileSection profile={undefined} onEdit={() => {}} />),
    ).toBe("");
  });

  it("a failed load (network, 500): the message, «Спробувати ще раз», and «Заповнити» still opens the form", () => {
    const out = html(
      <DeliveryProfileSection
        profile={undefined}
        loadFailed
        onEdit={() => {}}
      />,
    );
    expect(out).toContain(`role="alert">${t.loadFailed}</p>`);
    expect(out).toContain(`>${t.retry}</button>`);
    expect(out).toContain(`>${t.fill}</button>`);
    expect(out).not.toContain(t.empty);

    const onRetry = vi.fn();
    const onEdit = vi.fn();
    const tree = DeliveryProfileSection({
      profile: undefined,
      loadFailed: true,
      onRetry,
      onEdit,
    });
    (findButton(tree, t.retry)?.props.onClick as () => void)();
    (findButton(tree, t.fill)?.props.onClick as () => void)();
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledTimes(1);

    // While asking again: the button says so and is not pressed twice.
    const retrying = html(
      <DeliveryProfileSection
        profile={undefined}
        loadFailed
        retrying
        onEdit={() => {}}
      />,
    );
    expect(retrying).toMatch(
      new RegExp(
        `<button type="button" class="[^"]*" disabled="">${t.retrying}</button>`,
      ),
    );
  });

  it("editing: the fields of /checkout with the saved data, «Зберегти» / «Скасувати», instead of the values", () => {
    const out = html(
      <DeliveryProfileSection
        profile={profile}
        onEdit={() => {}}
        editor={<DeliveryProfileEditor {...editorProps} />}
      />,
    );
    expect(out).toContain(`>${checkoutTexts.firstName}</label>`);
    expect(out).toMatch(/value="Софія"/);
    expect(out).toMatch(/value="Шевченко"/);
    expect(out).toMatch(/value="\+380 67 123 45 67"/);
    expect(out).toContain(checkoutTexts.npPostomat);
    expect(out).toMatch(/type="radio" name="deliveryMethod" checked=""/);
    expect(out).toContain("Відділення №12");
    expect(out).toContain(`>${t.save}</button>`);
    expect(out).toContain(`>${t.cancel}</button>`);
    expect(out).not.toContain(`<dt>${t.recipientLabel}</dt>`);
    // No email field: it is the account's.
    expect(out).not.toContain('type="email"');
  });

  it("errors under their fields; a failed save above the buttons; the typed data stays", () => {
    const out = html(
      <DeliveryProfileEditor
        {...editorProps}
        values={{ ...editorProps.values, phone: "+380 67" }}
        errors={{ phone: "CHECKOUT_PHONE_INVALID" }}
        formError={t.saveFailed}
      />,
    );
    expect(out).toMatch(/aria-invalid="true"[^>]*value="\+380 67"/);
    expect(out).toContain(messages.CHECKOUT_PHONE_INVALID);
    expect(out).toContain(`role="alert">${t.saveFailed}</p>`);
  });

  it("«Скасувати» closes the form; «Зберегти» submits it", () => {
    const onCancel = vi.fn();
    const form = DeliveryProfileEditor({ ...editorProps, onCancel });
    (findButton(form, t.cancel)?.props.onClick as () => void)();
    expect(onCancel).toHaveBeenCalled();
    const onSave = vi.fn();
    const preventDefault = vi.fn();
    (
      DeliveryProfileEditor({ ...editorProps, onSave }).props.onSubmit as (
        event: unknown,
      ) => void
    )({ preventDefault });
    expect(preventDefault).toHaveBeenCalled();
    expect(onSave).toHaveBeenCalled();
  });

  it("between «Особисті дані» and «Вподобане»", () => {
    const out = html(
      <AccountView
        buyer={buyer}
        favoritesCount={0}
        skipped={0}
        busy={false}
        error={null}
        onLogout={() => {}}
        delivery={<DeliveryProfileSection profile={null} onEdit={() => {}} />}
      />,
    );
    const personal = out.indexOf(`>${buyerProfileTexts.personalTitle}</h2>`);
    const delivery = out.indexOf(`>${t.title}</h2>`);
    const favorites = out.indexOf(`>${buyerProfileTexts.favoritesTitle}</h2>`);
    expect(personal).toBeGreaterThan(-1);
    expect(delivery).toBeGreaterThan(personal);
    expect(favorites).toBeGreaterThan(delivery);
  });
});

describe("GET / PUT /api/me/delivery-profile", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("nothing saved yet (204) is no error: null, the empty state", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 204 })),
    );
    await expect(getDeliveryProfile()).resolves.toBeNull();
    const out = html(
      <DeliveryProfileSection profile={null} onEdit={() => {}} />,
    );
    expect(out).toContain(t.empty);
    expect(out).not.toContain(t.loadFailed);
  });

  it("a server error (500) is an error: the block shows the message with «Спробувати ще раз»", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: { code: "SERVICE_UNAVAILABLE", message: "boom" },
          }),
          { status: 500 },
        ),
      ),
    );
    await expect(getDeliveryProfile()).rejects.toBeInstanceOf(ApiError);
  });

  it("the saved profile comes back: PUT with the form's data, the answer shown in the block", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify(profile), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetch);
    const body = {
      firstName: "Софія",
      lastName: "Шевченко",
      phone: "+380671234567",
      deliveryMethod: "NP_WAREHOUSE" as const,
      cityRef: "mock-kyiv",
      cityName: "Київ",
      warehouseRef: "mock-kyiv-12",
      warehouseName: "Відділення №12",
      address: null,
    };
    await expect(putDeliveryProfile(body)).resolves.toEqual(profile);
    const [path, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/api/me/delivery-profile");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(String(init.body))).toEqual(body);
    expect(
      html(<DeliveryProfileSection profile={profile} onEdit={() => {}} />),
    ).toContain("<dd>Софія Шевченко</dd>");
  });
});
