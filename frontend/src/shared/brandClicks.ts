/* ---------- Clicks on brands: popularity for the order of the «Бренди» tiles ----------
 *
 * A click = a tap on a brand tile or «Перейти на сайт бренду». It goes to
 * POST /api/brands/clicks in the background: an error is never shown and never blocks the link.
 *
 * The server keeps nothing about the buyer (NFR-19), so repeated clicks are dropped here: one
 * click per brand and UTC day per tab session (sessionStorage). Without storage a click is sent
 * every time; the server's limit per IP address caps that.
 */

import { postBrandClick } from "../api/client";

const STORAGE_KEY = "fulla.brandClicks.v1";

interface SentToday {
  day: string;
  keys: string[];
}

type ClickStorage = Pick<Storage, "getItem" | "setItem">;

/**
 * Counts one click on the brand (its key or name) unless this tab already counted it today.
 * Returns whether the click was sent.
 */
export function recordBrandClick(
  brand: string,
  {
    storage = sessionStorageOrNull(),
    send = postBrandClick,
    now = new Date(),
  }: {
    storage?: ClickStorage | null;
    send?: (body: { key: string }) => Promise<void>;
    now?: Date;
  } = {},
): boolean {
  // The server normalises the key fully (BrandKey); this is only for "already sent".
  const key = brand.normalize("NFKC").trim().toLocaleLowerCase("uk");
  if (key === "") return false;
  const day = now.toISOString().slice(0, 10);
  const sent = readSent(storage, day);
  if (sent.keys.includes(key)) return false;
  writeSent(storage, { day, keys: [...sent.keys, key] });
  send({ key: brand }).catch(() => {
    // popularity is an extra: nothing to tell the buyer
  });
  return true;
}

function readSent(storage: ClickStorage | null, day: string): SentToday {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (raw == null) return { day, keys: [] };
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "day" in parsed &&
      "keys" in parsed &&
      parsed.day === day &&
      Array.isArray(parsed.keys)
    ) {
      return {
        day,
        keys: parsed.keys.filter((k): k is string => typeof k === "string"),
      };
    }
  } catch {
    // unreadable: start again
  }
  return { day, keys: [] };
}

function writeSent(storage: ClickStorage | null, sent: SentToday): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(sent));
  } catch {
    // blocked or full: the click is still sent
  }
}

function sessionStorageOrNull(): Storage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}
