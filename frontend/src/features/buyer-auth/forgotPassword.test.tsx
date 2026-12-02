import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { zodResolver } from "@hookform/resolvers/zod";
import { ApiError } from "../../api/client";
import {
  buyerAuthTexts,
  forgotPasswordTexts,
  loginTexts,
  messages,
} from "../../shared/messages.uk";
import {
  forgotPasswordSchemas,
  resetPasswordSchema,
} from "../../shared/validation";
import { routes } from "../../routes";
import {
  ForgotPasswordCard,
  ForgotPasswordPage,
  PASSWORD_CHANGED_PATH,
  resetError,
  type ForgotStep,
} from "./ForgotPasswordPage";
import { LoginPage, passwordChanged } from "./LoginPage";
import {
  forgotPasswordPath,
  parseResetEmail,
  parseResetFor,
  type LoginTab,
} from "./loginTabs";
import { requestPasswordReset } from "./passwordReset";

afterEach(() => {
  vi.unstubAllGlobals();
});

function render(element: React.ReactNode, url: string): string {
  return renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>{element}</MemoryRouter>
    </QueryClientProvider>,
  );
}

const BUYER_SENT =
  "Якщо акаунт з такою поштою існує, код підтвердження вже створено";

function card(audience: LoginTab, step: ForgotStep): string {
  return render(
    <ForgotPasswordCard
      audience={audience}
      step={step}
      onSent={() => undefined}
      onConfirm={vi.fn()}
      onRequestAgain={() => undefined}
    />,
    "/forgot-password",
  );
}

const STUB =
  "Скоро тут можна буде отримати лист для відновлення пароля. Поки що зверніться до команди FULLA.";

describe("«Забули пароль?» on /login", () => {
  it.each([
    ["/login", "/forgot-password?for=buyer", "buyer-password"],
    ["/login?tab=brand", "/forgot-password?for=brand", "brand-password"],
  ])("%s: a link under the password to %s", (url, href, passwordId) => {
    const html = render(<LoginPage />, url);
    const link = html.match(/<a[^>]*>Забули пароль\?<\/a>/)?.[0] ?? "";
    // a real link: reachable with Tab and opened with Enter
    expect(link).toContain(`href="${href}"`);
    expect(link).toMatch(/class="[^"]*_forgotLink/);
    // after the password field, before the submit button
    const password = html.indexOf(`id="${passwordId}"`);
    const forgot = html.indexOf("Забули пароль?");
    const submit = html.indexOf('type="submit"');
    expect(password).toBeGreaterThan(0);
    expect(forgot).toBeGreaterThan(password);
    expect(submit).toBeGreaterThan(forgot);
  });

  it("builds and reads the address of each tab", () => {
    for (const tab of ["buyer", "brand"] as const) {
      const search = new URL(forgotPasswordPath(tab), "http://x").searchParams;
      expect(parseResetFor(search)).toBe(tab);
    }
    expect(parseResetFor(new URLSearchParams(""))).toBe("buyer");
    expect(parseResetFor(new URLSearchParams("?for=admin"))).toBe("buyer");
  });
});

describe("/forgot-password before «Надіслати»", () => {
  it("brand: title, intro, «Email», «Надіслати» and the way back", () => {
    const html = render(<ForgotPasswordPage />, "/forgot-password?for=brand");
    expect(html).toMatch(/<h1[^>]*>Відновлення пароля<\/h1>/);
    expect(html).toContain("Введіть пошту, яку ви вказували при реєстрації");
    expect(html).toMatch(/<label[^>]*for="forgot-login"[^>]*>Email<\/label>/);
    const input = html.match(/<input[^>]*id="forgot-login"[^>]*>/)?.[0] ?? "";
    expect(input).toContain('type="email"');
    expect(input).toMatch(/autoComplete="email"/i);
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*>Надіслати<\/button>/);
    // the gold button of the buyer forms
    expect(html).toMatch(/<button class="[^"]*_submitGold[^"]*" type="submit"/);
    expect(html).toMatch(
      /<a[^>]*href="\/login\?tab=brand"[^>]*>Повернутися до входу<\/a>/,
    );
    // the live region is already there, still empty
    expect(html).toMatch(/<div role="status"[^>]*><\/div>/);
    expect(html).not.toContain(STUB);
  });

  it("buyer: «Email» (the link goes by email), the note for phone accounts, the way back to /login", () => {
    const html = render(<ForgotPasswordPage />, "/forgot-password?for=buyer");
    expect(html).toMatch(/<label[^>]*for="forgot-login"[^>]*>Email<\/label>/);
    const input = html.match(/<input[^>]*id="forgot-login"[^>]*>/)?.[0] ?? "";
    expect(input).toContain('type="email"');
    expect(input).toContain(
      'aria-describedby="forgot-intro forgot-email-only"',
    );
    expect(html).toContain(forgotPasswordTexts.buyerEmailOnly);
    expect(html).toMatch(
      /<a[^>]*href="\/login"[^>]*>Повернутися до входу<\/a>/,
    );
  });

  it("buyer from /account/profile: the email comes in the address and fills the field", () => {
    const path = forgotPasswordPath("buyer", "a+b@mail.com");
    expect(path).toBe("/forgot-password?for=buyer&email=a%2Bb%40mail.com");
    const search = new URL(path, "http://x").searchParams;
    expect(parseResetFor(search)).toBe("buyer");
    expect(parseResetEmail(search)).toBe("a+b@mail.com");
    expect(parseResetEmail(new URLSearchParams(""))).toBe("");
    expect(forgotPasswordPath("buyer", null)).toBe(
      "/forgot-password?for=buyer",
    );
  });
});

describe("/forgot-password after «Надіслати»", () => {
  it("brand: the stub in role=status and the gold «Повернутися до входу» → /login?tab=brand", () => {
    const html = card("brand", { step: "soon" });
    expect(html).toMatch(
      new RegExp(`<div role="status"[^>]*><p[^>]*>${STUB}</p></div>`),
    );
    expect(forgotPasswordTexts.sent).toBe(STUB);
    expect(html).not.toContain("<form");
    const links = html.match(/<a[^>]*>Повернутися до входу<\/a>/g) ?? [];
    expect(links).toHaveLength(1);
    expect(links[0]).toContain('href="/login?tab=brand"');
    expect(links[0]).toMatch(/class="[^"]*_linkButtonGold/);
  });

  it("buyer, DEMO: the neutral answer, the code in the gold block, «Код», «Новий пароль», «Повторіть пароль»", () => {
    const html = card("buyer", {
      step: "code",
      email: "sofia@mail.com",
      demoCode: "123456",
    });
    expect(forgotPasswordTexts.buyerSent).toBe(BUYER_SENT);
    expect(html).toMatch(
      /<div role="status"[^>]*><p[^>]*>Якщо акаунт з такою поштою існує, код підтвердження вже створено<\/p><p class="[^"]*_demoNotice[^"]*">DEMO: ваш код — 123456. Справжній лист поки не надсилається<\/p><\/div>/,
    );
    expect(html).toMatch(/<label[^>]*for="reset-code"[^>]*>Код<\/label>/);
    const code = html.match(/<input[^>]*id="reset-code"[^>]*>/)?.[0] ?? "";
    expect(code).toMatch(/autoComplete="one-time-code"/i);
    expect(code).toContain('inputMode="numeric"');
    expect(html).toMatch(
      /<label[^>]*for="reset-new"[^>]*>Новий пароль<\/label>/,
    );
    expect(html).toMatch(
      /<label[^>]*for="reset-confirm"[^>]*>Повторіть пароль<\/label>/,
    );
    expect(html).toMatch(
      /<button class="[^"]*_submitGold[^"]*" type="submit"[^>]*>Змінити пароль<\/button>/,
    );
    expect(html).toContain("Отримати новий код");
    // the email form is gone
    expect(html).not.toContain('id="forgot-login"');
  });

  it("buyer without a code in the answer (unknown email): the same answer and form, no DEMO block", () => {
    const html = card("buyer", {
      step: "code",
      email: "nobody@mail.com",
      demoCode: null,
    });
    expect(html).toContain(BUYER_SENT);
    expect(html).not.toContain("DEMO");
    expect(html).toContain('id="reset-code"');
  });

  it("brand: the stub sends nothing to the server", async () => {
    const post = vi.fn();
    await expect(
      requestPasswordReset({ for: "brand", login: "info@brand.ua" }, post),
    ).resolves.toEqual({ status: "soon" });
    expect(post).not.toHaveBeenCalled();
  });

  it.each([["123456"], [null]] as const)(
    "buyer: POST /api/buyer/password-reset/request with the email; demoCode %j is passed on",
    async (demoCode) => {
      const post = vi.fn(async () => ({ demoCode }));
      await expect(
        requestPasswordReset({ for: "buyer", login: "sofia@mail.com" }, post),
      ).resolves.toEqual({ status: "sent", demoCode });
      expect(post).toHaveBeenCalledWith("/api/buyer/password-reset/request", {
        email: "sofia@mail.com",
      });
    },
  );
});

describe("step 2: the code and the new password", () => {
  const options = { fields: {}, shouldUseNativeValidation: false } as const;
  const check = (code: string, newPassword: string, confirmPassword: string) =>
    zodResolver(resetPasswordSchema)(
      { code, newPassword, confirmPassword },
      undefined,
      options,
    );

  it("6 digits, the registration rules for the password, and the repeat must match", async () => {
    expect(
      (await check(" 123456 ", "new-secret-1", "new-secret-1")).values,
    ).toEqual({
      code: "123456",
      newPassword: "new-secret-1",
      confirmPassword: "new-secret-1",
    });
    expect(
      (await check("", "new-secret-1", "new-secret-1")).errors.code?.message,
    ).toBe(forgotPasswordTexts.codeRequired);
    for (const bad of ["12345", "1234567", "12a456"]) {
      expect(
        (await check(bad, "new-secret-1", "new-secret-1")).errors.code?.message,
      ).toBe(forgotPasswordTexts.codeInvalid);
    }
    expect(
      (await check("123456", "short", "short")).errors.newPassword?.message,
    ).toBe(messages.PASSWORD_TOO_SHORT);
    expect(
      (await check("123456", "new-secret-1", "other-secret")).errors
        .confirmPassword?.message,
    ).toBe(buyerAuthTexts.passwordsMismatch);
  });

  it("server errors: a wrong or dead code under «Код», a short password under its field, 429 under the button", () => {
    expect(resetError(new ApiError(400, "RESET_CODE_INVALID", {}))).toEqual({
      field: "code",
      code: "RESET_CODE_INVALID",
      message: messages.RESET_CODE_INVALID,
    });
    expect(
      resetError(
        new ApiError(400, "PASSWORD_TOO_SHORT", {
          newPassword: "PASSWORD_TOO_SHORT",
        }),
      ).field,
    ).toBe("newPassword");
    expect(resetError(new ApiError(429, "TOO_MANY_REQUESTS", {})).message).toBe(
      buyerAuthTexts.tooManyAttempts,
    );
    expect(resetError(new TypeError("offline")).message).toBe(
      buyerAuthTexts.network,
    );
  });

  it("there is no /reset-password page any more (no links)", () => {
    const paths = JSON.stringify(routes, (key, value: unknown) =>
      key === "element" ? undefined : value,
    );
    expect(paths).toContain('"path":"/forgot-password"');
    expect(paths).not.toContain('"path":"/reset-password"');
  });
});

describe("/login after the reset", () => {
  it("«Пароль змінено. Увійдіть з новим паролем» in role=status, only with ?reset=done", () => {
    expect(PASSWORD_CHANGED_PATH).toBe("/login?reset=done");
    expect(loginTexts.passwordChanged).toBe(
      "Пароль змінено. Увійдіть з новим паролем",
    );
    expect(passwordChanged(new URLSearchParams("reset=done"))).toBe(true);
    expect(passwordChanged(new URLSearchParams(""))).toBe(false);
    const html = render(<LoginPage />, PASSWORD_CHANGED_PATH);
    expect(html).toMatch(
      new RegExp(`<p role="status"[^>]*>${loginTexts.passwordChanged}</p>`),
    );
    expect(render(<LoginPage />, "/login")).not.toContain(
      loginTexts.passwordChanged,
    );
  });
});

describe("the field of /forgot-password", () => {
  const options = { fields: {}, shouldUseNativeValidation: false } as const;

  it.each([
    ["brand", "", buyerAuthTexts.emailRequired],
    ["brand", "no-at-sign", buyerAuthTexts.emailInvalid],
    ["brand", "0671234567", buyerAuthTexts.emailInvalid],
    ["buyer", "  ", buyerAuthTexts.emailRequired],
    ["buyer", "12345", buyerAuthTexts.emailInvalid],
    // The code is created for the account's email.
    ["buyer", "0671234567", buyerAuthTexts.emailInvalid],
  ] as const)(
    "%s %j: an error and «Надіслати» does nothing",
    async (audience, login, message) => {
      // react-hook-form calls onSubmit only when the resolver has no errors
      const result = await zodResolver(forgotPasswordSchemas[audience])(
        { login },
        undefined,
        options,
      );
      expect(result.errors.login?.message).toBe(message);
      expect(result.values).toEqual({});
    },
  );

  it.each([
    ["brand", " Info@Brand.UA ", "info@brand.ua"],
    ["buyer", " Buyer@Mail.com ", "buyer@mail.com"],
  ] as const)("%s %j passes", async (audience, login, value) => {
    const result = await zodResolver(forgotPasswordSchemas[audience])(
      { login },
      undefined,
      options,
    );
    expect(result.errors).toEqual({});
    expect(result.values).toEqual({ login: value });
  });
});
