/* ---------- Likes for «Популярне зараз» (ADR-0031 п. 6) ----------
 *
 * A like = a product added to «Вподобане» (the heart, a swipe right). It goes to
 * POST /api/feed/likes in the background: anonymous (the server counts likes per product and
 * hour, nothing about the buyer), an error is never shown. One like per product and UTC day per
 * tab session (sessionStorage), like brandClicks.ts; the server's limit per IP address caps the
 * rest.
 */
import { postProductLike } from "../api/client";

const STORAGE_KEY = "fulla.productLikes.v1";

type LikeStorage = Pick<Storage, "getItem" | "setItem">;

/** Sends one like unless this tab already sent it today; returns whether it was sent. */
export function recordProductLike(
  productId: string,
  {
    storage = sessionStorageOrNull(),
    send = postProductLike,
    now = new Date(),
  }: {
    storage?: LikeStorage | null;
    send?: (body: { productId: string }) => Promise<void>;
    now?: Date;
  } = {},
): boolean {
  if (productId === "") return false;
  const day = now.toISOString().slice(0, 10);
  const sent = readSent(storage, day);
  if (sent.includes(productId)) return false;
  writeSent(storage, day, [...sent, productId]);
  send({ productId }).catch(() => {
    // popularity is an extra: nothing to tell the buyer
  });
  return true;
}

function readSent(storage: LikeStorage | null, day: string): string[] {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (raw == null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "day" in parsed &&
      "ids" in parsed &&
      parsed.day === day &&
      Array.isArray(parsed.ids)
    ) {
      return parsed.ids.filter((id): id is string => typeof id === "string");
    }
  } catch {
    // unreadable: start again
  }
  return [];
}

function writeSent(
  storage: LikeStorage | null,
  day: string,
  ids: readonly string[],
): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify({ day, ids }));
  } catch {
    // blocked or full: the like is still sent
  }
}

function sessionStorageOrNull(): Storage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}
