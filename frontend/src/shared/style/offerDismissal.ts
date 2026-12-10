/**
 * «Налаштуй стрічку під себе за 30 секунд»: offered once to a logged-in buyer (after
 * registration, and once to the buyers who had an account before) who has chosen nothing yet.
 * «Пропустити», «Налаштувати» or a save hides it for good on this browser.
 */
import { useSyncExternalStore } from "react";
import { browserStorage, safeGet, safeSet } from "../storage";

export const STYLE_OFFER_KEY = "fulla.styleOffer.dismissed.v1";

const listeners = new Set<() => void>();

function read(): boolean {
  const storage = browserStorage();
  return storage !== undefined && safeGet(storage, STYLE_OFFER_KEY) === "1";
}

export function dismissStyleOffer(): void {
  const storage = browserStorage();
  if (storage !== undefined) safeSet(storage, STYLE_OFFER_KEY, "1");
  for (const listener of listeners) listener();
}

export function useStyleOfferDismissed(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read,
    () => true,
  );
}
