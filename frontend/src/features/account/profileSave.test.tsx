import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { ApiError } from "../../api/client";
import type { BuyerMe } from "../../api/types";
import { buyerProfileTexts as t } from "../../shared/messages";
import { PersonalSection } from "./AccountDetails";
import { PasswordForm, PersonalDataForm } from "./ProfileForms";
import {
  PROFILE_SAVE_TIMEOUT_MS,
  RequestTimeoutError,
  errorSummary,
  hasProfileChanges,
  profileErrors,
  profileFormValues,
  submitProfile,
  whileSaving,
  withTimeout,
  type ProfileFormValues,
} from "./profileApi";

/**
 * Bug of 2026-12-03: on /account/profile, «Зберегти» with nothing changed left the button at
 * «Зберігаємо…» with its spinner for ever. The dev backend never answered the PATCH, and the
 * form waited without a limit. Now: no change → no request; every request ends within 15 s;
 * the saving state is always cleared; the server's error is shown over the buttons.
 */

const buyer: BuyerMe = {
  id: "b1",
  name: "Софія",
  email: "sofia@mail.com",
  phone: null,
  birthDate: "2001-05-09",
  createdAt: "2026-11-30T10:00:00Z",
};

const ORDER = [
  "name",
  "email",
  "phone",
  "birthDate",
  "currentPassword",
] as const;

const form = (change: Partial<ProfileFormValues> = {}): ProfileFormValues => ({
  ...profileFormValues(buyer),
  ...change,
});

afterEach(() => {
  vi.useRealTimers();
});

/** The form as the page starts: the first form's submit button. */
function page(me: BuyerMe = buyer) {
  return renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <PersonalSection
          buyer={me}
          onEdit={() => {}}
          editor={<PersonalDataForm buyer={me} onClose={() => {}} />}
        />
        <PasswordForm email={me.email} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The «Особисті дані» form only (the password form follows it). */
const personalForm = (html: string) =>
  html.slice(
    html.indexOf('aria-labelledby="account-personal"'),
    html.indexOf('aria-labelledby="profile-password-title"'),
  );

describe("without changes «Зберегти» is disabled and nothing is sent", () => {
  it("the page starts with «Зберегти» of «Особисті дані» disabled", () => {
    const submit =
      personalForm(page()).match(/<button[^>]*type="submit"[^>]*>/)?.[0] ?? "";
    expect(submit).toContain('disabled=""');
    expect(submit).not.toContain("aria-busy");
    // The password form is not affected.
    const password = page().slice(page().indexOf("profile-password-title"));
    expect(
      password.match(/<button[^>]*type="submit"[^>]*>/)?.[0],
    ).not.toContain("disabled");
  });

  it("the saved data as typed is no change: empty phone = null, date as YYYY-MM-DD", () => {
    expect(hasProfileChanges(buyer, form())).toBe(false);
    expect(hasProfileChanges(buyer, form({ phone: "  " }))).toBe(false);
    expect(hasProfileChanges(buyer, form({ email: " Sofia@Mail.com " }))).toBe(
      false,
    );
    expect(hasProfileChanges(buyer, form({ name: " Софія " }))).toBe(false);
    // The current password alone changes nothing.
    expect(
      hasProfileChanges(buyer, form({ currentPassword: "secret-123" })),
    ).toBe(false);
    // No date saved, none typed.
    const noDate = { ...buyer, birthDate: null };
    expect(hasProfileChanges(noDate, { ...form(), birthDate: "" })).toBe(false);
  });

  it("any real change enables it", () => {
    expect(hasProfileChanges(buyer, form({ name: "Софія П." }))).toBe(true);
    expect(hasProfileChanges(buyer, form({ phone: "0671234567" }))).toBe(true);
    expect(hasProfileChanges(buyer, form({ email: "" }))).toBe(true);
    expect(hasProfileChanges(buyer, form({ birthDate: "2001-05-10" }))).toBe(
      true,
    );
    expect(hasProfileChanges(buyer, form({ birthDate: "" }))).toBe(true);
  });
});

describe("«Зберігаємо…» always ends", () => {
  it("after a 400: the spinner goes and the text is shown over the buttons", async () => {
    const saving: boolean[] = [];
    const outcome = await whileSaving(
      (value) => saving.push(value),
      () =>
        submitProfile(form({ email: "new@mail.com" }), async () => {
          throw new ApiError(401, "WRONG_PASSWORD", {
            currentPassword: "WRONG_PASSWORD",
          });
        }),
    );
    expect(saving).toEqual([true, false]);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(errorSummary(outcome.errors, ORDER)).toBe(
      "Неправильний поточний пароль",
    );

    const taken = profileErrors(
      new ApiError(409, "EMAIL_TAKEN_OR_INVALID", {
        email: "EMAIL_TAKEN_OR_INVALID",
      }),
    );
    expect(errorSummary(taken, ORDER)).toBe(
      "Цей email уже використовує інший акаунт",
    );
  });

  it("after a 500: the spinner goes and a message is shown, never silence", async () => {
    const saving: boolean[] = [];
    const outcome = await whileSaving(
      (value) => saving.push(value),
      () =>
        submitProfile(form({ name: "Софія П." }), async () => {
          // A 500 without the envelope (the client makes it SERVICE_UNAVAILABLE).
          throw new ApiError(500, "SERVICE_UNAVAILABLE");
        }),
    );
    expect(saving).toEqual([true, false]);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(errorSummary(outcome.errors, ORDER)).toBeTruthy();
  });

  it("even when the task itself throws", async () => {
    const saving: boolean[] = [];
    await expect(
      whileSaving(
        (value) => saving.push(value),
        async () => {
          throw new Error("boom");
        },
      ),
    ).rejects.toThrow("boom");
    expect(saving).toEqual([true, false]);
  });

  it("a server that never answers: after 15 s «Не вдалося зберегти. Спробуйте ще раз»", async () => {
    vi.useFakeTimers();
    expect(PROFILE_SAVE_TIMEOUT_MS).toBe(15_000);
    let signal: AbortSignal | null = null;
    const saving: boolean[] = [];
    const done = whileSaving(
      (value) => saving.push(value),
      () =>
        submitProfile(form({ name: "Софія П." }), () =>
          withTimeout((s) => {
            signal = s;
            return new Promise<BuyerMe>(() => {});
          }, PROFILE_SAVE_TIMEOUT_MS),
        ),
    );
    await vi.advanceTimersByTimeAsync(PROFILE_SAVE_TIMEOUT_MS - 1);
    expect(saving).toEqual([true]);
    await vi.advanceTimersByTimeAsync(1);
    const outcome = await done;
    expect(saving).toEqual([true, false]);
    expect(signal!.aborted).toBe(true);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(errorSummary(outcome.errors, ORDER)).toBe(
      "Не вдалося зберегти. Спробуйте ще раз",
    );
    expect(profileErrors(new RequestTimeoutError()).form).toBe(t.saveFailed);
  });

  it("an answer in time is not cut off", async () => {
    vi.useFakeTimers();
    const saved = { ...buyer, name: "Софія П." };
    const answer = withTimeout(async () => saved, PROFILE_SAVE_TIMEOUT_MS);
    await expect(answer).resolves.toEqual(saved);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("success: «Збережено», then the cabinet", () => {
  it("the saved account comes back, and the text is «Збережено»", async () => {
    const saved = { ...buyer, name: "Софія П." };
    const saving: boolean[] = [];
    const outcome = await whileSaving(
      (value) => saving.push(value),
      () => submitProfile(form({ name: "Софія П." }), async () => saved),
    );
    expect(saving).toEqual([true, false]);
    expect(outcome).toEqual({ ok: true, value: saved });
    expect(t.saved).toBe("Збережено");
  });

  it("the error line sits over the buttons, «Збережено» under them", () => {
    const html = personalForm(page());
    const alert = html.indexOf('role="alert"');
    const submit = html.indexOf('type="submit"');
    const status = html.indexOf('role="status"');
    expect(alert).toBeGreaterThan(0);
    expect(alert).toBeLessThan(submit);
    expect(status).toBeGreaterThan(submit);
  });
});
