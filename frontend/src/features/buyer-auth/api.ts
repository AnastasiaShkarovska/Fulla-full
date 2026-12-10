import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { ApiError, apiPost } from "../../api/client";
import type {
  BuyerCredentialsRequest,
  BuyerRegisterRequest,
  BuyerSessionResponse,
  ErrorCode,
} from "../../api/types";
import { toFormErrors } from "../../shared/errors";
import { forgetLocalStyle } from "../../shared/style/styleSync";
import {
  forgetLocalFavorites,
  queueGuestFavorites,
  syncAppFavorites,
} from "../../shared/favoritesSync";
import { buyerAuthTexts as t, messages } from "../../shared/messages.uk";
import { resetForNewSession } from "../../shared/session";

/** Where a buyer lands after registration: the profile page (/account). */
export const PATH_AFTER_REGISTER = "/account";

/**
 * POST /api/buyer/register (US-02, api.md §2.3, ADR-0016): creates the account by email or
 * phone with the name, and logs the buyer in. Only these three fields are sent.
 */
export function registerBuyer(
  body: BuyerRegisterRequest,
): Promise<BuyerSessionResponse> {
  return apiPost<BuyerSessionResponse>("/api/buyer/register", {
    name: body.name.trim(),
    login: body.login,
    password: body.password,
  });
}

/** Registration = account + session (US-02); then the guest «Вподобане» is merged (ADR-0012). */
export function useRegisterBuyer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: BuyerRegisterRequest): Promise<MergeResult> => {
      await registerBuyer(body);
      return startBuyerSession(queryClient);
    },
  });
}

/** What the buyer sees after a failed registration, in Ukrainian; never a raw server text. */
export interface RegisterErrors {
  name?: string;
  login?: string;
  password?: string;
  form?: string;
}

/** A field code of the envelope → the text under that field on /register. */
function fieldText(
  field: "name" | "login" | "password",
  code: ErrorCode,
): string {
  if (field === "login" && code === "EMAIL_TAKEN_OR_INVALID")
    return t.loginTaken;
  if (field === "login" && code === "LOGIN_INVALID") return t.loginInvalid;
  // Empty or longer than 50: the client already checks both, so the server says it only when
  // they differ; the length text covers both («Імʼя — до 50 символів» / «Введіть імʼя»).
  if (field === "name" && code === "VALIDATION_FAILED") return t.nameInvalid;
  return messages[code];
}

/**
 * The error of POST /api/buyer/register spread over the form (api.md §2.3, ADR-0016):
 * LOGIN_INVALID (400) and a taken email or phone (409, one neutral text) → under «Email або
 * номер телефону»; VALIDATION_FAILED on the name → under «Імʼя»; PASSWORD_TOO_SHORT → under
 * «Пароль»; 429 and no connection → one message under the button.
 */
export function registerErrors(error: unknown): RegisterErrors {
  // `fetch` threw: no answer at all.
  if (!(error instanceof ApiError)) return { form: t.network };

  const { fields, form } = toFormErrors(error, {
    name: "name",
    login: "login",
    password: "password",
  } as const);
  const result: RegisterErrors = {};
  if (fields.name) result.name = fieldText("name", fields.name);
  if (fields.login) result.login = fieldText("login", fields.login);
  if (fields.password) result.password = fieldText("password", fields.password);

  switch (form) {
    case null:
      break;
    case "EMAIL_TAKEN_OR_INVALID":
    case "LOGIN_INVALID":
      result.login = fieldText("login", form);
      break;
    case "PASSWORD_TOO_SHORT":
      result.password = messages.PASSWORD_TOO_SHORT;
      break;
    case "TOO_MANY_REQUESTS":
      result.form = t.tooManyAttempts;
      break;
    case "SERVICE_UNAVAILABLE":
      // The proxy answered without the envelope: the backend is not reachable.
      result.form = t.network;
      break;
    default:
      result.form = messages[form];
  }
  return result;
}

/** The outcome of «Створити акаунт»: where to go next, or what to show on the form. */
export type RegisterOutcome =
  | { ok: true; next: string; skipped: number }
  | { ok: false; errors: RegisterErrors };

/** Router state of /account after login or registration: products that did not fit. */
export interface AccountLocationState {
  skippedFavorites?: number;
}

/** Sends the form (`send` = the mutation) and turns the answer into what the page does next. */
export async function submitRegistration(
  body: BuyerRegisterRequest,
  send: (body: BuyerRegisterRequest) => Promise<unknown>,
): Promise<RegisterOutcome> {
  try {
    const result = await send(body);
    const skipped =
      typeof result === "object" && result !== null && "skipped" in result
        ? Number((result as MergeResult).skipped)
        : 0;
    return { ok: true, next: PATH_AFTER_REGISTER, skipped };
  } catch (error) {
    return { ok: false, errors: registerErrors(error) };
  }
}

/**
 * The body of POST /api/buyer/login (api.md §2.3, US-03): «Ваше імʼя» trimmed, «Email або
 * номер телефону» as typed (the server parses it like at registration), the password.
 */
export function buyerLoginBody(
  credentials: BuyerCredentialsRequest,
): BuyerCredentialsRequest {
  return {
    name: credentials.name.trim(),
    login: credentials.login.trim(),
    password: credentials.password,
  };
}

/** POST /api/buyer/login: 401 EMAIL_NOT_FOUND / WRONG_PASSWORD / NAME_MISMATCH (ADR-0018). */
export function loginBuyer(
  credentials: BuyerCredentialsRequest,
): Promise<BuyerSessionResponse> {
  return apiPost<BuyerSessionResponse>(
    "/api/buyer/login",
    buyerLoginBody(credentials),
  );
}

/** Where a buyer lands after login or registration: the profile page. */
export const PATH_AFTER_LOGIN = "/account";

/** What the merge of the guest «Вподобане» did; `skipped` = products that did not fit. */
export interface MergeResult {
  skipped: number;
}

/**
 * After login or registration (ADR-0012, US-02 S1, US-03 S1): the guest's «Вподобане» of this
 * browser is queued for the account first (before the session query learns about the login, so
 * the visit's sync can't replace it), then the queries of the guest are forgotten (the new
 * session also gives the new CSRF cookie), then «Вподобане» is synced with the server: the
 * union of both lists (no duplicates, at most 100), with the cards of the catalogue.
 */
export async function startBuyerSession(
  queryClient: QueryClient,
): Promise<MergeResult> {
  queueGuestFavorites();
  await resetForNewSession(queryClient);
  return syncAppFavorites(queryClient);
}

/** Login: start the session, forget the guest's queries, merge «Вподобане». */
export function useBuyerLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (
      credentials: BuyerCredentialsRequest,
    ): Promise<MergeResult> => {
      await loginBuyer(credentials);
      return startBuyerSession(queryClient);
    },
  });
}

/** POST /api/buyer/logout. */
export function logoutBuyer(): Promise<void> {
  return apiPost<void>("/api/buyer/logout");
}

/**
 * «Вийти» on /account: ends the session; the local «Вподобане» and its queue are emptied (the
 * list stays on the server and comes back at the next login, ADR-0012), the queries of the
 * account are forgotten.
 */
export function useBuyerLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: logoutBuyer,
    onSuccess: async () => {
      forgetLocalFavorites();
      // «Твій стиль» stays in the account; this browser forgets it.
      forgetLocalStyle();
      await resetForNewSession(queryClient);
    },
  });
}
