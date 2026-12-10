/**
 * «Твій стиль» of a logged-in buyer, kept on the server (GET / PUT /api/me/style-preferences).
 * The copy in this browser (stylePreferences.ts) is what the pages read:
 *
 * - a change (the form, «Персональна стрічка») is written here at once and sent; until the
 *   server has it, it stays marked «unsent» and the next sync sends it again;
 * - a sync (on every visit with a BUYER session, so also right after login or registration)
 *   sends what was chosen here and not sent yet — a guest's choices move to the account — if it
 *   is newer than what the account has; otherwise the account's preferences replace the copy;
 * - logout forgets the copy here; the server keeps everything.
 */
import { useEffect } from "react";
import { ApiError, apiGet, apiPut } from "../../api/client";
import type {
  StylePreferences,
  StylePreferencesRequest,
} from "../../api/types";
import { useSession } from "../session";
import {
  isEmptyStyle,
  parseStyle,
  styleStore,
  toRequest,
  type StyleStore,
} from "./stylePreferences";

export const STYLE_PATH = "/api/me/style-preferences";

export interface StyleServer {
  get(): Promise<StylePreferences>;
  put(body: StylePreferencesRequest): Promise<StylePreferences>;
}

export const styleServer: StyleServer = {
  get: () => apiGet<StylePreferences>(STYLE_PATH),
  put: (body) => apiPut<StylePreferences>(STYLE_PATH, body),
};

function newer(local: string | null, server: string | null): boolean {
  if (server === null) return true;
  if (local === null) return false;
  return Date.parse(local) > Date.parse(server);
}

/** One sync with the account (see the top of the file). */
export async function syncStyle(
  store: StyleStore = styleStore,
  server: StyleServer = styleServer,
): Promise<void> {
  const local = store.read();
  const saved = parseStyle(await server.get());
  const send =
    local.unsent &&
    !isEmptyStyle(local.prefs) &&
    newer(local.changedAt, saved.updatedAt);
  if (!send) {
    store.fromServer(saved);
    return;
  }
  try {
    store.fromServer(parseStyle(await server.put(toRequest(local.prefs))));
  } catch (error) {
    // Refused (a brand gone from the catalogue…): the account's version wins. A network
    // failure keeps the copy unsent for the next visit.
    if (error instanceof ApiError && error.status === 400) {
      store.fromServer(saved);
      return;
    }
    throw error;
  }
}

/**
 * A change of the preferences: here at once (the feed reorders without waiting), then on the
 * server when logged in. Resolves with what is in force; rejects when the server refused it
 * (the copy here keeps the change, marked unsent).
 */
export async function saveStyle(
  prefs: StylePreferences,
  loggedIn: boolean,
  store: StyleStore = styleStore,
  server: StyleServer = styleServer,
): Promise<StylePreferences> {
  store.change(prefs);
  if (!loggedIn) return prefs;
  const saved = parseStyle(await server.put(toRequest(prefs)));
  store.fromServer(saved);
  return saved;
}

/** Logout: the copy in this browser is forgotten (the account keeps its preferences). */
export function forgetLocalStyle(store: StyleStore = styleStore): void {
  store.clear();
}

/** Rendered once (Layout): with a BUYER session, every visit syncs with the account. */
export function useStyleSync(): void {
  const isBuyer = useSession().data?.accountType === "BUYER";
  useEffect(() => {
    if (isBuyer) void syncStyle().catch(() => undefined);
  }, [isBuyer]);
}
