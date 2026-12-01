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
import {
  BIRTH_YEAR_MIN,
  birthYearMax,
  birthYearValue,
} from "../../shared/validation";

/** The form of «Особисті дані» as typed (all texts). */
export interface ProfileFormValues {
  name: string;
  email: string;
  phone: string;
  /** Optional (ADR-0024); empty = not given. */
  birthYear: string;
  currentPassword: string;
}

/** PATCH /api/me/profile (api.md §2.3): blank email / phone / birth year → null (removed). */
export function profileBody(form: ProfileFormValues): BuyerProfileRequest {
  return {
    name: form.name.trim(),
    email: form.email.trim() === "" ? null : form.email.trim(),
    phone: form.phone.trim() === "" ? null : form.phone.trim(),
    birthYear: birthYearValue(form.birthYear),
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
      apiPatch<BuyerMe>("/api/me/profile", body),
    onSuccess: (me) => applySavedProfile(queryClient, me),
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
  "name" | "email" | "phone" | "birthYear" | "currentPassword";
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
  if (field === "birthYear" && code === "VALIDATION_FAILED")
    return t.birthYearInvalid(BIRTH_YEAR_MIN, birthYearMax());
  return messages[code];
}

/**
 * The error of PATCH /api/me/profile spread over the form: a 400 format error, a 409 taken
 * email or phone (named: the buyer is logged in) and a 401 WRONG_PASSWORD under their fields;
 * 429 and no connection once under the button. The entered data stays in the form.
 */
export function profileErrors(error: unknown): FormErrorTexts<ProfileField> {
  if (!(error instanceof ApiError))
    return { fields: {}, form: buyerAuthTexts.network };
  const { fields, form } = toFormErrors(error, {
    name: "name",
    email: "email",
    phone: "phone",
    birthYear: "birthYear",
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
