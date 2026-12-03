/**
 * Saves the worn set (PUT /api/me/avatar) one request at a time, latest state wins: while a
 * request is in flight, new sets only replace the one waiting; when it returns, the newest
 * waiting set is sent. So fast clicks never lose a change and an older answer never overwrites
 * a newer choice. Plain code (no React), so it is tested without a DOM.
 */
import { ApiError } from "../../api/client";
export interface AvatarSaverOptions {
  put: (itemIds: string[]) => Promise<{ itemIds: string[] }>;
  /** The server's set after the last request, when nothing newer is waiting. */
  onSaved: (itemIds: string[]) => void;
  /** A request failed; the newer waiting sets are dropped (the caller re-reads the server). */
  onFailed: (error: unknown) => void;
}

export interface AvatarSaver {
  save: (itemIds: string[]) => void;
  /** Resolves when nothing is in flight or waiting (for the tests). */
  idle: () => Promise<void>;
}

export function createAvatarSaver({
  put,
  onSaved,
  onFailed,
}: AvatarSaverOptions): AvatarSaver {
  let waiting: string[] | null = null;
  let running: Promise<void> | null = null;

  async function run(): Promise<void> {
    while (waiting !== null) {
      const next = waiting;
      waiting = null;
      try {
        const saved = await put(next);
        if (waiting === null) onSaved(saved.itemIds);
      } catch (error) {
        waiting = null;
        onFailed(error);
      }
    }
    running = null;
  }

  return {
    save(itemIds) {
      waiting = itemIds;
      running ??= run();
    },
    idle: () => running ?? Promise.resolve(),
  };
}

/**
 * A 404 NOT_FOUND from PUT /api/me/avatar means the backend runs older code than the page: it
 * was started before the wardrobe existed (2026-11-30: Vite showed the new page at once, the
 * backend was not restarted, so every save failed). Retrying never helps, so in development
 * the console says what to do; the buyer sees the usual «Не вдалося зберегти вбрання».
 */
export function staleBackendHint(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  if (error.status === 404 && error.code === "NOT_FOUND") {
    return (
      "PUT /api/me/avatar → 404 NOT_FOUND: the running backend is older than this page " +
      "(no wardrobe endpoint, ADR-0023). Stop `npm run dev` with Ctrl+C and start it again, " +
      "so the new code and the migration V20261208_1200 are loaded."
    );
  }
  // The page only ever sends sets that wardrobe.ts accepts, so a 400 on itemIds means the
  // backend's AvatarCatalog lacks an item the page has (2026-12-03: the magic wand, a backend
  // started before the item was added).
  if (error.status === 400 && error.fields.itemIds === "VALIDATION_FAILED") {
    return (
      "PUT /api/me/avatar → 400 on itemIds: the running backend does not know an item of this " +
      "page (AvatarCatalog.java is older than wardrobe.ts). Stop `npm run dev` with Ctrl+C and " +
      "start it again."
    );
  }
  return null;
}
