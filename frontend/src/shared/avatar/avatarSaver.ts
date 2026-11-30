/**
 * Saves the worn set (PUT /api/me/avatar) one request at a time, latest state wins: while a
 * request is in flight, new sets only replace the one waiting; when it returns, the newest
 * waiting set is sent. So fast clicks never lose a change and an older answer never overwrites
 * a newer choice. Plain code (no React), so it is tested without a DOM.
 */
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
