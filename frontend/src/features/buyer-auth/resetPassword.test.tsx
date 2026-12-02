import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { zodResolver } from "@hookform/resolvers/zod";
import { ApiError } from "../../api/client";
import {
  buyerAuthTexts,
  loginTexts,
  messages,
  resetPasswordTexts as t,
} from "../../shared/messages.uk";
import { resetPasswordSchema } from "../../shared/validation";
import { routes } from "../../routes";
import { LoginPage, passwordChanged } from "./LoginPage";
import {
  PASSWORD_CHANGED_PATH,
  ResetPasswordCard,
  resetError,
} from "./ResetPasswordPage";

// /reset-password?token=… (ADR-0026): the page of the email link.

function render(element: React.ReactNode, url = "/reset-password"): string {
  return renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>{element}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("/reset-password", () => {
  it("is a route", () => {
    const paths = JSON.stringify(routes, (key, value: unknown) =>
      key === "element" ? undefined : value,
    );
    expect(paths).toContain('"path":"/reset-password"');
  });

  it("with a token: the new password, its repeat and «Зберегти пароль»", () => {
    const html = render(<ResetPasswordCard token="abc" onSubmit={vi.fn()} />);
    expect(html).toMatch(/<h1[^>]*>Новий пароль<\/h1>/);
    for (const id of ["reset-new", "reset-confirm"]) {
      expect(html).toContain(`for="${id}"`);
      const input = html.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))?.[0];
      expect(input).toMatch(/autoComplete="new-password"/i);
    }
    expect(html).toContain(buyerAuthTexts.passwordHint(8));
    expect(html).toMatch(
      /<button[^>]*type="submit"[^>]*>Зберегти пароль<\/button>/,
    );
  });

  it("without a token: says so and offers a new link, no form", () => {
    const html = render(<ResetPasswordCard token="" onSubmit={vi.fn()} />);
    expect(html).toContain(t.missingToken);
    expect(html).not.toContain("<form");
    expect(html).toMatch(
      /<a[^>]*href="\/forgot-password\?for=buyer"[^>]*>Надіслати нове посилання<\/a>/,
    );
  });

  it("the same rules as at registration, and the repeat must match", async () => {
    const options = { fields: {}, shouldUseNativeValidation: false } as const;
    const check = (newPassword: string, confirmPassword: string) =>
      zodResolver(resetPasswordSchema)(
        { newPassword, confirmPassword },
        undefined,
        options,
      );
    expect((await check("new-secret-1", "new-secret-1")).errors).toEqual({});
    expect((await check("short", "short")).errors.newPassword?.message).toBe(
      messages.PASSWORD_TOO_SHORT,
    );
    expect(
      (await check("new-secret-1", "other-secret")).errors.confirmPassword
        ?.message,
    ).toBe(buyerAuthTexts.passwordsMismatch);
    expect(
      (await check("new-secret-1", "")).errors.confirmPassword?.message,
    ).toBe(buyerAuthTexts.confirmRequired);
  });

  it("server errors: a dead link and 429 once under the button, a short password under its field", () => {
    expect(resetError(new ApiError(400, "RESET_TOKEN_INVALID", {}))).toEqual({
      field: "root",
      code: "RESET_TOKEN_INVALID",
      message: messages.RESET_TOKEN_INVALID,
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
});

describe("/login after the reset", () => {
  it("«Пароль змінено, увійдіть з новим паролем» in role=status, only with ?reset=done", () => {
    expect(PASSWORD_CHANGED_PATH).toBe("/login?reset=done");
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
