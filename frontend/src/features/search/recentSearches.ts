import {
  browserStorage,
  safeGet,
  safeRemove,
  safeSet,
  type KeyValueStorage,
} from "../../shared/storage";

/**
 * The buyer's last 5 searches, in this browser only (never sent anywhere, NFR-19): shown when
 * the empty search box opens, each with ✕. Newest first; the same query (any case) once.
 */
export const RECENT_KEY = "fulla.recentSearches.v1";
export const RECENT_MAX = 5;

export function readRecent(
  storage: KeyValueStorage | undefined = browserStorage(),
): string[] {
  const raw = safeGet(storage, RECENT_KEY);
  if (raw === null) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value
      .filter((item): item is string => typeof item === "string")
      .slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

function write(storage: KeyValueStorage | undefined, list: string[]): void {
  if (list.length === 0) safeRemove(storage, RECENT_KEY);
  else safeSet(storage, RECENT_KEY, JSON.stringify(list));
}

/** The query goes first; an older copy of it (any case) and the 6th entry go. */
export function addRecent(
  query: string,
  storage: KeyValueStorage | undefined = browserStorage(),
): string[] {
  const clean = query.trim();
  if (clean === "") return readRecent(storage);
  const key = clean.toLocaleLowerCase("uk");
  const list = [
    clean,
    ...readRecent(storage).filter(
      (item) => item.toLocaleLowerCase("uk") !== key,
    ),
  ].slice(0, RECENT_MAX);
  write(storage, list);
  // What is really stored now (a blocked storage keeps nothing).
  return readRecent(storage);
}

export function removeRecent(
  query: string,
  storage: KeyValueStorage | undefined = browserStorage(),
): string[] {
  const list = readRecent(storage).filter((item) => item !== query);
  write(storage, list);
  return list;
}
