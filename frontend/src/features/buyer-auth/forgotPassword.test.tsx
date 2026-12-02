import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { zodResolver } from "@hookform/resolvers/zod";
import { buyerAuthTexts, forgotPasswordTexts } from "../../shared/messages.uk";
import { forgotPasswordSchemas } from "../../shared/validation";
import { ForgotPasswordCard, ForgotPasswordPage } from "./ForgotPasswordPage";
import { LoginPage } from "./LoginPage";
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
  "Якщо такий акаунт існує, ми надіслали посилання для відновлення";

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
  it.each([
    ["buyer", "/login", BUYER_SENT],
    ["brand", "/login?tab=brand", STUB],
  ] as const)(
    "%s: the answer in role=status and «Повернутися до входу» → %s",
    (audience: LoginTab, loginHref, text) => {
      const html = render(
        <ForgotPasswordCard
          audience={audience}
          sent={true}
          onSent={() => undefined}
        />,
        "/forgot-password",
      );
      expect(html).toMatch(
        new RegExp(`<div role="status"[^>]*><p[^>]*>${text}</p></div>`),
      );
      expect(forgotPasswordTexts.sent).toBe(STUB);
      expect(forgotPasswordTexts.buyerSent).toBe(BUYER_SENT);
      // the form is gone; the main green button leads back to the right tab
      expect(html).not.toContain("<form");
      const links = html.match(/<a[^>]*>Повернутися до входу<\/a>/g) ?? [];
      expect(links).toHaveLength(1);
      expect(links[0]).toContain(`href="${loginHref}"`);
      expect(links[0]).toMatch(/class="[^"]*_linkButton/);
    },
  );

  it("brand: the stub sends nothing to the server", async () => {
    const post = vi.fn();
    await expect(
      requestPasswordReset({ for: "brand", login: "info@brand.ua" }, post),
    ).resolves.toEqual({ status: "soon" });
    expect(post).not.toHaveBeenCalled();
  });

  it("buyer: POST /api/buyer/password-reset with the email, the same answer for any email", async () => {
    const post = vi.fn(async () => undefined);
    await expect(
      requestPasswordReset({ for: "buyer", login: "sofia@mail.com" }, post),
    ).resolves.toEqual({ status: "sent" });
    expect(post).toHaveBeenCalledWith("/api/buyer/password-reset", {
      email: "sofia@mail.com",
    });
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
    // A phone can't receive the link (ADR-0026).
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
