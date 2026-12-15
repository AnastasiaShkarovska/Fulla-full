import { readFileSync } from "node:fs";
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
import { AccountView } from "./AccountPage";
import { BuyerProfileView } from "./BuyerProfilePage";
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
        skipped={0}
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
  it("shows the name and the email, and «Редагувати» leading to /account/profile", () => {
    const html = account(buyer);
    const block =
      /<section[^>]*aria-labelledby="account-personal"[^>]*>[\s\S]*?<\/section>/.exec(
        html,
      )?.[0] ?? "";
    expect(block).toMatch(/<h2[^>]*>Особисті дані<\/h2>/);
    expect(block).toContain("<dd>Софія</dd>");
    expect(block).toContain("<dd>sofia@mail.com</dd>");
    // Every field is shown, an empty one as «Не вказано» (birthDate.test.tsx).
    expect(block).toContain("<dt>Телефон</dt>");
    // The title and «✎ Редагувати» (a pencil and the text) on one row, the fields under them.
    expect(block).toMatch(
      /<h2 id="account-personal"[^>]*>Особисті дані<\/h2><a[^>]*href="\/account\/profile"[^>]*><svg[^>]*aria-hidden="true"[\s\S]*?<\/svg><span[^>]*>Редагувати<\/span><\/a><\/div><dl/,
    );
    // Under the greeting, before «Вподобане».
    expect(html.indexOf("Привіт, Софія!")).toBeLessThan(
      html.indexOf("Особисті дані"),
    );
    expect(html.indexOf("Особисті дані")).toBeLessThan(
      html.indexOf("account-favorites"),
    );
  });

  it("shows the phone when there is one", () => {
    const html = account({ ...buyer, email: null, phone: "+380671234567" });
    expect(html).toContain("<dt>Телефон</dt><dd>+380671234567</dd>");
  });

  it("/account/profile is protected like /account (RequireBuyer)", () => {
    const find = (
      list: RouteObject[],
      parents: RouteObject[] = [],
    ): RouteObject[] | null => {
      for (const route of list) {
        if (route.path === "/account/profile") return [...parents, route];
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

describe("/account/profile: the page", () => {
  const html = renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <BuyerProfileView buyer={buyer} />
      </MemoryRouter>
    </QueryClientProvider>,
  );

  it("two forms with labelled fields", () => {
    expect(html).toMatch(/<h1[^>]*>Редагування профілю<\/h1>/);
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
    const phoneOnly = renderToString(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <BuyerProfileView
            buyer={{ ...buyer, email: null, phone: "+380671234567" }}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );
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

  it("«Зберегти» and «Скасувати» (back to /account) in both forms; no sizes here", () => {
    expect(
      html.match(/<button[^>]*type="submit"[^>]*>Зберегти<\/button>/g),
    ).toHaveLength(2);
    expect(
      html.match(/<a[^>]*href="\/account"[^>]*>Скасувати<\/a>/g),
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
    expect(account(saved)).toContain("Привіт, Софія П.!");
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

describe("/account: «Редагувати» and «Перейти у вподобане» are gold buttons", () => {
  const read = (path: string) =>
    readFileSync(
      decodeURIComponent(new URL(path, import.meta.url).pathname),
      "utf8",
    );
  const css = read("./AccountPage.module.css");
  const tokens = read("../../shared/tokens.css");
  const rule = (selector: string) =>
    new RegExp(
      `\\n${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`,
    ).exec(css)?.[1] ?? "";

  /** WCAG relative luminance contrast of two #rrggbb colours. */
  function contrast(a: string, b: string): number {
    const lum = (hex: string) => {
      const [r, g, bl] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
    };
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi! + 0.05) / (lo! + 0.05);
  }
  const token = (name: string) =>
    new RegExp(`--${name}:\\s*(#[0-9a-f]{6});`).exec(tokens)?.[1] ?? "";

  it("gold tokens with dark text pass WCAG AA (≥ 4.5:1), also on hover", () => {
    expect(token("color-gold")).toBe("#c9a44c");
    expect(token("color-gold-hover")).toBe("#b08d3c");
    expect(tokens).toMatch(/--color-on-gold:\s*var\(--color-black\);/);
    const black = token("color-black");
    expect(contrast(black, token("color-gold"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(black, token("color-gold-hover"))).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it("gold (the shared class), 47px tall with 17px text, never shrinking", () => {
    const edit = rule(".edit");
    expect(edit).toMatch(
      /composes:\s*gold from "\.\.\/\.\.\/shared\/goldButton\.module\.css";/,
    );
    expect(edit).toMatch(/min-height:\s*var\(--account-edit-height\);/);
    expect(edit).toMatch(/font-size:\s*var\(--account-edit-font-size\);/);
    expect(tokens).toMatch(/--account-edit-height:\s*47px;/);
    expect(tokens).toMatch(/--account-edit-font-size:\s*1\.0625rem;/);
    expect(edit).toMatch(/flex:\s*none;/);
    expect(edit).not.toMatch(/width:\s*100%/);
  });

  it("the fields: a 2 × 2 grid (one column on a phone); «✎ Редагувати» a small text link", () => {
    expect(rule(".personal")).toMatch(
      /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\);/,
    );
    expect(rule(".personal")).toMatch(/margin:\s*0;/);
    expect(rule(".favorites")).toMatch(
      /container:\s*account-card \/ inline-size;/,
    );
    expect(css).toMatch(
      /@container account-card \(width < 360px\) \{\s*\.personal \{\s*grid-template-columns: minmax\(0, 1fr\);/,
    );
    const link = rule(".editLink,\n.editLink:hover:not(:disabled)");
    expect(link).toMatch(/background:\s*none;/);
    expect(link).toMatch(/border:\s*none;/);
    expect(link).toMatch(/color:\s*var\(--account-link-color\);/);
    // The pencil and the text stay a link, the title on the other side of the row.
    expect(rule(".cardHead")).toMatch(/justify-content:\s*space-between;/);
  });

  it("the card titles share one small, uppercase, semibold style, on the left", () => {
    const title = rule(".favoritesTitle");
    expect(title).toMatch(/text-align:\s*left;/);
    expect(title).toMatch(/text-transform:\s*uppercase;/);
    expect(title).toMatch(/font-weight:\s*var\(--font-weight-semibold\);/);
  });

  it("«Мій кабінет» is the deep gold (≥ 4.5:1 on the white card); the greeting stays black", () => {
    expect(token("color-gold-text")).toBe("#8c6b00");
    expect(
      contrast(token("color-gold-text"), token("color-white")),
    ).toBeGreaterThanOrEqual(4.5);
    expect(rule(".pageHeading")).toMatch(
      /color:\s*var\(--account-heading-color\);/,
    );
    expect(tokens).toMatch(
      /--account-heading-color:\s*var\(--color-gold-text\);/,
    );
    expect(rule(".title")).not.toMatch(/color:/);
    expect(rule(".hello")).not.toMatch(/color:/);
  });

  it("«Перейти у вподобане →» is the card's link, pressed to its bottom", () => {
    expect(rule(".goldLink")).toMatch(
      /composes:\s*gold from "\.\.\/\.\.\/shared\/goldButton\.module\.css";/,
    );
    expect(account(buyer)).toMatch(
      /<a[^>]*class="[^"]*cardLink[^"]*"[^>]*href="\/favorites"/,
    );
    expect(rule(".cardLink")).toMatch(/margin-top:\s*auto;/);
  });
});
