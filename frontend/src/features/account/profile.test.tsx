import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, type RouteObject } from "react-router";
import { ApiError } from "../../api/client";
import type { BuyerMe, BuyerProfileRequest } from "../../api/types";
import { routes } from "../../routes";
import { buyerMeQueryKey } from "../../shared/buyerSession";
import { buyerProfileTexts as t, messages } from "../../shared/messages";
import { RequireBuyer } from "../../shared/RequireBuyer";
import examples from "../../shared/validation.examples.json";
import {
  buyerPasswordSchema,
  buyerProfileSchema,
  isOptionalEmail,
  isOptionalPhone,
  todayIso,
} from "../../shared/validation";
import { PersonalSection } from "./AccountDetails";
import { AccountView } from "./AccountPage";
import { PasswordForm, PersonalDataForm } from "./ProfileForms";
import {
  applySavedProfile,
  passwordErrors,
  profileErrors,
  submitPassword,
  submitProfile,
} from "./profileApi";

const buyer: BuyerMe = {
  id: "b1",
  name: "Софія",
  email: "sofia@mail.com",
  phone: null,
  birthDate: null,
  createdAt: "2026-11-30T10:00:00Z",
};

const noop = () => {};

function account(me: BuyerMe) {
  return renderToString(
    <MemoryRouter>
      <AccountView
        buyer={me}
        favoritesCount={0}
        busy={false}
        error={null}
        onLogout={noop}
      />
    </MemoryRouter>,
  );
}

/** Zod's messages by field path, for one input. */
function issues(result: {
  success: boolean;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}) {
  const byField: Record<string, string> = {};
  for (const issue of result.error?.issues ?? []) {
    byField[String(issue.path[0])] ??= issue.message;
  }
  return byField;
}

describe("/account: «Особисті дані»", () => {
  const personal = (me: BuyerMe, editor?: ReactNode) =>
    renderToString(
      <PersonalSection buyer={me} onEdit={noop} editor={editor} />,
    );

  it("rows with the name and the email; «✎ Редагувати» on the right of the title", () => {
    const block = personal(buyer);
    expect(block).toContain("<dd>Софія</dd>");
    expect(block).toContain("<dd>sofia@mail.com</dd>");
    expect(block).toMatch(
      /<h2 id="account-personal"[^>]*>Особисті дані<\/h2><button[^>]*><svg[^>]*aria-hidden="true"[\s\S]*?<\/svg><span[^>]*>Редагувати<\/span><\/button><\/div><dl/,
    );
  });

  it("shows the phone when there is one", () => {
    expect(
      personal({ ...buyer, email: null, phone: "+380671234567" }),
    ).toContain("<dt>Телефон</dt><dd>+380671234567</dd>");
  });

  it("edited in place: the form instead of the rows, no «Редагувати»", () => {
    const block = personal(buyer, <form />);
    expect(block).toContain("<form>");
    expect(block).not.toContain("<dl");
    expect(block).not.toContain("Редагувати");
  });

  it("/account is protected (RequireBuyer)", () => {
    const find = (
      list: RouteObject[],
      parents: RouteObject[] = [],
    ): RouteObject[] | null => {
      for (const route of list) {
        if (route.path === "/account") return [...parents, route];
        const found = route.children
          ? find(route.children, [...parents, route])
          : null;
        if (found) return found;
      }
      return null;
    };
    const chain = find(routes);
    const parent = chain?.[chain.length - 2];
    expect((parent?.element as { type?: unknown } | undefined)?.type).toBe(
      RequireBuyer,
    );
  });
});

/** Both forms of «Дані», as the tab shows them while the personal data is edited. */
function forms(me: BuyerMe) {
  return renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <PersonalSection
          buyer={me}
          onEdit={noop}
          editor={<PersonalDataForm buyer={me} onClose={noop} />}
        />
        <PasswordForm email={me.email} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("/account/profile: the page", () => {
  const html = forms(buyer);

  it("two forms with labelled fields", () => {
    expect(html).toMatch(/<h2[^>]*>Особисті дані<\/h2>/);
    expect(html).toMatch(/<h2[^>]*>Змінити пароль<\/h2>/);
    for (const id of [
      "profile-name",
      "profile-email",
      "profile-phone",
      "profile-current-password",
      "password-current",
      "password-new",
      "password-confirm",
    ]) {
      expect(html).toContain(`for="${id}"`);
      expect(html).toContain(`id="${id}"`);
    }
    // The hints are tied to their fields.
    expect(html).toMatch(
      /id="profile-current-password"[^>]*aria-describedby="profile-current-password-hint"/,
    );
    expect(html).toContain("Потрібен, якщо змінюєте email або номер телефону");
  });

  it("«Змінити пароль» is a block collapsed by default: its title is the <summary>", () => {
    const block = /<details[^>]*>[\s\S]*?<\/details>/.exec(html)?.[0] ?? "";
    // closed: no `open` attribute
    expect(block).toMatch(/^<details class="[^"]*"(?! open)>/);
    expect(block).toMatch(
      /^<details[^>]*><summary[^>]*><h2[^>]*>Змінити пароль<\/h2><\/summary>/,
    );
    for (const id of ["password-current", "password-new", "password-confirm"])
      expect(block).toContain(`id="${id}"`);
    // «Особисті дані» stays open, with its own «Поточний пароль» for the email / phone.
    expect(block).not.toContain('id="profile-current-password"');
  });

  it("«Забули поточний пароль?» under both «Поточний пароль»: to /forgot-password with the email", () => {
    const links = html.match(/<a[^>]*>Забули поточний пароль\?<\/a>/g) ?? [];
    expect(links).toHaveLength(2);
    for (const link of links)
      expect(link).toContain(
        'href="/forgot-password?for=buyer&amp;email=sofia%40mail.com"',
      );
    // each one right after its password field
    for (const id of ["profile-current-password", "password-current"]) {
      const field = html.indexOf(`id="${id}"`);
      const next = html.indexOf("Забули поточний пароль?", field);
      expect(next).toBeGreaterThan(field);
    }
  });

  it("a phone-only buyer gets the link without an email", () => {
    const phoneOnly = forms({ ...buyer, email: null, phone: "+380671234567" });
    expect(phoneOnly).toContain('href="/forgot-password?for=buyer"');
  });

  it("«Дата народження»: a native date field from 1900-01-01 to today, «Необовʼязково» under it", () => {
    const input =
      html.match(/<input[^>]*id="profile-birth-date"[^>]*>/)?.[0] ?? "";
    expect(input).toContain('type="date"');
    expect(input).toContain('min="1900-01-01"');
    expect(input).toContain(`max="${todayIso()}"`);
    expect(input).toContain('aria-describedby="profile-birth-date-hint"');
    expect(html).toMatch(
      /<label[^>]*for="profile-birth-date"[^>]*>Дата народження<\/label>/,
    );
    expect(html).toMatch(
      /<p id="profile-birth-date-hint"[^>]*>Необовʼязково<\/p>/,
    );
  });

  it("«Зберегти» and «Скасувати» (closes the form) in both forms; no sizes here", () => {
    expect(
      html.match(/<button[^>]*type="submit"[^>]*>Зберегти<\/button>/g),
    ).toHaveLength(2);
    expect(
      html.match(/<button[^>]*type="button"[^>]*>Скасувати<\/button>/g),
    ).toHaveLength(2);
    expect(html).not.toMatch(/Розмір/);
  });
});

describe("/account/profile: validation (the rules of the server)", () => {
  const schema = buyerProfileSchema({ email: buyer.email, phone: null });
  const form = (patch: Partial<Record<string, string>>) => ({
    name: "Софія",
    email: "sofia@mail.com",
    phone: "",
    birthDate: "",
    currentPassword: "",
    ...patch,
  });

  it("the same email and phone examples as @OptionalEmail / @OptionalPhone (R-T17)", () => {
    for (const { value, valid } of examples.optionalEmail) {
      expect(isOptionalEmail(value), value).toBe(valid);
    }
    for (const { value, valid } of examples.optionalPhone) {
      expect(isOptionalPhone(value), value).toBe(valid);
    }
  });

  it("the name is required; email and phone are checked; one of them must stay", () => {
    expect(issues(schema.safeParse(form({ name: "  " }))).name).toBe(
      "Введіть імʼя",
    );
    expect(issues(schema.safeParse(form({ email: "no-at" }))).email).toBe(
      t.emailInvalid,
    );
    expect(issues(schema.safeParse(form({ phone: "12" }))).phone).toBe(
      t.phoneInvalid,
    );
    const neither = issues(schema.safeParse(form({ email: " ", phone: "" })));
    expect(neither.email).toBe(t.contactRequired);
    expect(neither.phone).toBe(t.contactRequired);
  });

  it("the current password only when the email or the phone changes", () => {
    expect(schema.safeParse(form({ name: "Софія П." })).success).toBe(true);
    // The same email in another case is not a change.
    expect(schema.safeParse(form({ email: " SOFIA@mail.com " })).success).toBe(
      true,
    );
    expect(
      issues(schema.safeParse(form({ email: "new@mail.com" }))).currentPassword,
    ).toBe(t.currentPasswordRequired);
    expect(
      issues(schema.safeParse(form({ phone: "0671234567" }))).currentPassword,
    ).toBe(t.currentPasswordRequired);
    expect(
      schema.safeParse(
        form({ email: "new@mail.com", currentPassword: "secret-123" }),
      ).success,
    ).toBe(true);
  });

  it("password: the current one, the registration rules and the repeat", () => {
    const pass = (patch: Partial<Record<string, string>>) =>
      issues(
        buyerPasswordSchema.safeParse({
          currentPassword: "secret-123",
          newPassword: "new-secret-1",
          confirmPassword: "new-secret-1",
          ...patch,
        }),
      );
    expect(pass({})).toEqual({});
    expect(pass({ currentPassword: "" }).currentPassword).toBe(
      t.currentPasswordRequired,
    );
    expect(
      pass({ newPassword: "short", confirmPassword: "short" }).newPassword,
    ).toBe(messages.PASSWORD_TOO_SHORT);
    expect(pass({ confirmPassword: "other-pass" }).confirmPassword).toBe(
      "Паролі не збігаються",
    );
  });
});

describe("/account/profile: server errors and success", () => {
  it("a taken email or phone is named under its field", () => {
    expect(
      profileErrors(
        new ApiError(409, "EMAIL_TAKEN_OR_INVALID", {
          email: "EMAIL_TAKEN_OR_INVALID",
        }),
      ),
    ).toEqual({ fields: { email: t.emailTaken } });
    expect(
      profileErrors(
        new ApiError(409, "EMAIL_TAKEN_OR_INVALID", {
          phone: "EMAIL_TAKEN_OR_INVALID",
        }),
      ),
    ).toEqual({ fields: { phone: t.phoneTaken } });
    expect(
      profileErrors(
        new ApiError(400, "EMAIL_TAKEN_OR_INVALID", {
          email: "EMAIL_TAKEN_OR_INVALID",
        }),
      ),
    ).toEqual({ fields: { email: t.emailInvalid } });
  });

  it("a missing or wrong current password goes under «Поточний пароль»", () => {
    expect(
      profileErrors(
        new ApiError(401, "WRONG_PASSWORD", {
          currentPassword: "WRONG_PASSWORD",
        }),
      ),
    ).toEqual({ fields: { currentPassword: t.wrongCurrentPassword } });
    expect(
      profileErrors(
        new ApiError(400, "VALIDATION_FAILED", {
          currentPassword: "VALIDATION_FAILED",
        }),
      ),
    ).toEqual({ fields: { currentPassword: t.currentPasswordRequired } });
    expect(
      profileErrors(
        new ApiError(400, "VALIDATION_FAILED", {
          email: "VALIDATION_FAILED",
          phone: "VALIDATION_FAILED",
        }),
      ),
    ).toEqual({
      fields: { email: t.contactRequired, phone: t.contactRequired },
    });
  });

  it("too many attempts and no connection: one message over the buttons", () => {
    expect(profileErrors(new ApiError(429, "TOO_MANY_REQUESTS")).form).toBe(
      "Забагато спроб, спробуйте пізніше",
    );
    expect(profileErrors(new TypeError("fetch failed")).form).toBe(
      "Не вдалося зберегти. Спробуйте ще раз",
    );
  });

  it("password errors: wrong current, weak new", () => {
    expect(
      passwordErrors(
        new ApiError(401, "WRONG_PASSWORD", {
          currentPassword: "WRONG_PASSWORD",
        }),
      ),
    ).toEqual({ fields: { currentPassword: t.wrongCurrentPassword } });
    expect(
      passwordErrors(
        new ApiError(400, "PASSWORD_TOO_SHORT", {
          newPassword: "PASSWORD_TOO_SHORT",
        }),
      ),
    ).toEqual({ fields: { newPassword: messages.PASSWORD_TOO_SHORT } });
  });

  it("success: blank email / phone are sent as null; the saved account replaces the cached one", async () => {
    let sent: BuyerProfileRequest | null = null;
    const saved = {
      ...buyer,
      name: "Софія П.",
      email: null,
      phone: "+380671234567",
    };
    const outcome = await submitProfile(
      {
        name: " Софія П. ",
        email: " ",
        phone: "0671234567",
        birthDate: " 2002-03-15 ",
        currentPassword: "secret-123",
      },
      async (body) => {
        sent = body;
        return saved;
      },
    );
    expect(outcome).toEqual({ ok: true, value: saved });
    expect(sent).toEqual({
      name: "Софія П.",
      email: null,
      phone: "0671234567",
      birthDate: "2002-03-15",
      currentPassword: "secret-123",
    });

    const queryClient = new QueryClient();
    queryClient.setQueryData(buyerMeQueryKey, buyer);
    await applySavedProfile(queryClient, saved);
    // The greeting on /account and the header read this cache (useBuyerSession).
    expect(queryClient.getQueryData(buyerMeQueryKey)).toEqual(saved);
    expect(account(saved)).toContain("Привіт, Софія П.");
  });

  it("success of the password change; a failure keeps the texts for the form", async () => {
    expect(
      await submitPassword(
        { currentPassword: "secret-123", newPassword: "new-secret-1" },
        async () => undefined,
      ),
    ).toEqual({ ok: true, value: null });
    const failed = await submitPassword(
      { currentPassword: "wrong", newPassword: "new-secret-1" },
      async () => {
        throw new ApiError(401, "WRONG_PASSWORD", {
          currentPassword: "WRONG_PASSWORD",
        });
      },
    );
    expect(failed).toEqual({
      ok: false,
      errors: { fields: { currentPassword: t.wrongCurrentPassword } },
    });
  });
});
