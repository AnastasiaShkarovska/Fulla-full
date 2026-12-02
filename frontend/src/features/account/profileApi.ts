import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { ApiError, apiPatch, apiPost } from "../../api/client";
import type {
  BuyerMe,
  BuyerPasswordRequest,
  BuyerProfileRequest,
  ErrorCode,
} from "../../api/types";
import { buyerMeQueryKey } from "../../shared/buyerSession";
import { toFormErrors } from "../../shared/errors";
import {
  buyerAuthTexts,
  buyerProfileTexts as t,
  messages,
} from "../../shared/messages.uk";
import { sessionQueryKey } from "../../shared/session";
import { birthDateValue, knownBirthDate } from "../../shared/validation";

/** PATCH /api/me/profile waits at most this long, then «Не вдалося зберегти. Спробуйте ще раз». */
export const PROFILE_SAVE_TIMEOUT_MS = 15_000;

/** The server did not answer in time; the request is aborted. */
export class RequestTimeoutError extends Error {
  constructor() {
    super("request timed out");
    this.name = "RequestTimeoutError";
  }
}

/**
 * Starts a request with an AbortSignal and gives up after `ms`: the promise always settles, so
 * a server that never answers can't leave the form at «Зберігаємо…» (2026-12-03 bug).
 */
export function withTimeout<T>(
  start: (signal: AbortSignal) => Promise<T>,
  ms: number,
): Promise<T> {
  const controller = new AbortController();
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      controller.abort();
      reject(new RequestTimeoutError());
    }, ms);
    start(controller.signal)
      .then(resolve, reject)
      .finally(() => clearTimeout(timer));
  });
}

/**
 * Sets the «Зберігаємо…» state for the time of `task` and ALWAYS clears it — after a success,
 * an error and a timeout alike.
 */
export async function whileSaving<T>(
  setSaving: (saving: boolean) => void,
  task: () => Promise<T>,
): Promise<T> {
  setSaving(true);
  try {
    return await task();
  } finally {
    setSaving(false);
  }
}

/** The form of «Особисті дані» as typed (all texts). */
export interface ProfileFormValues {
  name: string;
  email: string;
  phone: string;
  /** Optional (ADR-0027): "YYYY-MM-DD" from <input type="date">; empty = not given. */
  birthDate: string;
  currentPassword: string;
}

/** The saved account as the form shows it (all texts; none = ""). */
export function profileFormValues(me: BuyerMe): ProfileFormValues {
  return {
    name: me.name,
    email: me.email ?? "",
    phone: me.phone ?? "",
    birthDate: knownBirthDate(me.birthDate) ?? "",
    currentPassword: "",
  };
}

/** A blank text is «none», like null from the server. */
const orNull = (value: string | null | undefined) => {
  const text = (value ?? "").trim();
  return text === "" ? null : text;
};

/**
 * Whether the form differs from the saved account: name, email (any case), phone (empty = null)
 * and the date of birth as "YYYY-MM-DD". The current password alone is not a change. Without a
 * change «Зберегти» is disabled and nothing is sent.
 */
export function hasProfileChanges(
  saved: BuyerMe,
  form: ProfileFormValues,
): boolean {
  return (
    form.name.trim() !== saved.name.trim() ||
    orNull(form.email)?.toLowerCase() !== orNull(saved.email)?.toLowerCase() ||
    orNull(form.phone) !== orNull(saved.phone) ||
    orNull(form.birthDate) !== (knownBirthDate(saved.birthDate) ?? null)
  );
}

/** PATCH /api/me/profile (api.md §2.3): blank email / phone / date of birth → null (removed). */
export function profileBody(form: ProfileFormValues): BuyerProfileRequest {
  return {
    name: form.name.trim(),
    email: form.email.trim() === "" ? null : form.email.trim(),
    phone: form.phone.trim() === "" ? null : form.phone.trim(),
    birthDate: birthDateValue(form.birthDate),
    currentPassword: form.currentPassword === "" ? null : form.currentPassword,
  };
}

/**
 * Saves «Особисті дані»; the answer replaces the cached account, so the greeting on /account and
 * the header show the new name at once. The session's login may have changed: asked again.
 */
export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: BuyerProfileRequest) =>
      withTimeout(
        (signal) => apiPatch<BuyerMe>("/api/me/profile", body, signal),
        PROFILE_SAVE_TIMEOUT_MS,
      ),
    // Not awaited: the save is done once the answer is here; re-reading the session must not
    // keep the button at «Зберігаємо…».
    onSuccess: (me) => {
      void applySavedProfile(queryClient, me);
    },
  });
}

/** The saved account replaces the cached one (/account greeting, header); the session is re-read. */
export function applySavedProfile(
  queryClient: QueryClient,
  me: BuyerMe,
): Promise<void> {
  queryClient.setQueryData(buyerMeQueryKey, me);
  return queryClient.invalidateQueries({ queryKey: sessionQueryKey });
}

/** POST /api/me/password: 204; the other sessions of the buyer end, this one stays. */
export function useChangePassword() {
  return useMutation({
    mutationFn: (body: BuyerPasswordRequest) =>
      apiPost<void>("/api/me/password", body),
  });
}

export type ProfileField =
  "name" | "email" | "phone" | "birthDate" | "currentPassword";
export type PasswordField = "currentPassword" | "newPassword";

/** Field texts and one message for the whole form, in Ukrainian; never a raw server text. */
export interface FormErrorTexts<Field extends string> {
  fields: Partial<Record<Field, string>>;
  form?: string;
}

function commonFormText(code: ErrorCode): string {
  if (code === "TOO_MANY_REQUESTS") return buyerAuthTexts.tooManyAttempts;
  if (code === "SERVICE_UNAVAILABLE") return buyerAuthTexts.network;
  return messages[code];
}

/** The texts under a field of /account/profile for a code of the error envelope. */
function fieldText(
  field: ProfileField | PasswordField,
  code: ErrorCode,
  status: number,
) {
  if (code === "WRONG_PASSWORD") return t.wrongCurrentPassword;
  // 409 = taken, 400 = the format (the same code, api.md §3.2).
  if (field === "email" && code === "EMAIL_TAKEN_OR_INVALID")
    return status === 409 ? t.emailTaken : t.emailInvalid;
  if (field === "phone" && code === "EMAIL_TAKEN_OR_INVALID")
    return t.phoneTaken;
  if (field === "phone" && code === "LOGIN_INVALID") return t.phoneInvalid;
  if ((field === "email" || field === "phone") && code === "VALIDATION_FAILED")
    return t.contactRequired;
  if (field === "currentPassword" && code === "VALIDATION_FAILED")
    return t.currentPasswordRequired;
  if (field === "name" && code === "VALIDATION_FAILED")
    return buyerAuthTexts.nameInvalid;
  if (field === "birthDate" && code === "VALIDATION_FAILED")
    return t.birthDateInvalid;
  return messages[code];
}

/**
 * The error of PATCH /api/me/profile spread over the form: a 400 format error, a 409 taken
 * email or phone (named: the buyer is logged in) and a 401 WRONG_PASSWORD under their fields;
 * 429 and no connection once under the button. The entered data stays in the form.
 */
export function profileErrors(error: unknown): FormErrorTexts<ProfileField> {
  // No answer in 15 s, no connection, or a request the browser stopped.
  if (!(error instanceof ApiError)) return { fields: {}, form: t.saveFailed };
  const { fields, form } = toFormErrors(error, {
    name: "name",
    email: "email",
    phone: "phone",
    birthDate: "birthDate",
    currentPassword: "currentPassword",
  } as const);
  const result: FormErrorTexts<ProfileField> = { fields: {} };
  for (const [field, code] of Object.entries(fields) as [
    ProfileField,
    ErrorCode,
  ][]) {
    result.fields[field] = fieldText(field, code, error.status);
  }
  if (form !== null) result.form = commonFormText(form);
  return result;
}

/**
 * The one line over the buttons: the form's message, else the first field's text in form order
 * («Неправильний поточний пароль», «Цей email уже використовує інший акаунт»). The texts under
 * the fields stay too.
 */
export function errorSummary<Field extends string>(
  errors: FormErrorTexts<Field>,
  order: readonly Field[],
): string | null {
  if (errors.form) return errors.form;
  for (const field of order) {
    const text = errors.fields[field];
    if (text !== undefined) return text;
  }
  return null;
}

/** The error of POST /api/me/password: WRONG_PASSWORD and PASSWORD_TOO_SHORT under their fields. */
export function passwordErrors(error: unknown): FormErrorTexts<PasswordField> {
  if (!(error instanceof ApiError))
    return { fields: {}, form: buyerAuthTexts.network };
  const { fields, form } = toFormErrors(error, {
    currentPassword: "currentPassword",
    newPassword: "newPassword",
  } as const);
  const result: FormErrorTexts<PasswordField> = { fields: {} };
  for (const [field, code] of Object.entries(fields) as [
    PasswordField,
    ErrorCode,
  ][]) {
    result.fields[field] = fieldText(field, code, error.status);
  }
  if (form === "WRONG_PASSWORD")
    result.fields.currentPassword = t.wrongCurrentPassword;
  else if (form === "PASSWORD_TOO_SHORT")
    result.fields.newPassword = messages.PASSWORD_TOO_SHORT;
  else if (form !== null) result.form = commonFormText(form);
  return result;
}

/** What a submit did: saved, or the texts to show on the form. */
export type SubmitOutcome<Field extends string, Value> =
  { ok: true; value: Value } | { ok: false; errors: FormErrorTexts<Field> };

/** Sends «Особисті дані» (`send` = the mutation) and turns the answer into what the form shows. */
export async function submitProfile(
  form: ProfileFormValues,
  send: (body: BuyerProfileRequest) => Promise<BuyerMe>,
): Promise<SubmitOutcome<ProfileField, BuyerMe>> {
  try {
    return { ok: true, value: await send(profileBody(form)) };
  } catch (error) {
    return { ok: false, errors: profileErrors(error) };
  }
}

/** Sends «Зміна пароля»; the repeat of the new password is checked only in the browser. */
export async function submitPassword(
  form: { currentPassword: string; newPassword: string },
  send: (body: BuyerPasswordRequest) => Promise<void>,
): Promise<SubmitOutcome<PasswordField, null>> {
  try {
    await send({
      currentPassword: form.currentPassword,
      newPassword: form.newPassword,
    });
    return { ok: true, value: null };
  } catch (error) {
    return { ok: false, errors: passwordErrors(error) };
  }
}
