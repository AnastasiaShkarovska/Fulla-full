/**
 * The buyer's feed state in this browser (CLAUDE.md §3, INV-05), under one versioned
 * localStorage key:
 * - `viewedIds`: cards already liked or skipped, so a viewed card does not come back — not after
 *   visiting another page, reloading the tab or changing the filters — for repeatAfterDays
 *   days (ADR-0031 п. 3); `viewedAt` keeps when each was decided (ms). An ID stored without a
 *   date (data from before ADR-0031) counts from the first time it is read;
 * - `brandScores`: the taste per brand (brandAffinity.ts), optional (older data has none);
 * - `memory`: streaks, recent skips and what was seen (swipeMemory.ts), optional.
 *
 * The liked products themselves live in «Вподобане» (shared/productLists.ts) — one source of
 * truth. Broken JSON, another version or a blocked storage simply start from empty state;
 * each field is read and written without losing the other.
 */
import {
  browserStorage,
  safeGet,
  safeSet,
  type KeyValueStorage,
} from "../../shared/storage";
import { NO_SCORES, type BrandScores } from "./brandAffinity";
import { FEED_RULES } from "./feedRules";
import { emptyProgress, type FeedProgress } from "./queue";
import { EMPTY_MEMORY, parseMemory, type SwipeMemory } from "./swipeMemory";

export const FEED_SESSION_STORAGE_KEY = "fulla.feedSession.v1";

/** How long a decided card stays out of the feed (ms). */
export const REPEAT_AFTER_MS = FEED_RULES.repeatAfterDays * 24 * 60 * 60 * 1000;

interface StoredSession {
  version: 1;
  viewedIds: string[];
  viewedAt?: Record<string, number>;
  brandScores?: Record<string, number>;
  memory?: SwipeMemory;
}

interface Session {
  /** Only the IDs decided less than repeatAfterDays ago. */
  viewedIds: string[];
  viewedAt: Record<string, number>;
  brandScores: BrandScores;
  memory: SwipeMemory;
}

const EMPTY_SESSION: Session = {
  viewedIds: [],
  viewedAt: {},
  brandScores: NO_SCORES,
  memory: EMPTY_MEMORY,
};

function readSession(
  storage: KeyValueStorage | undefined,
  now: number = Date.now(),
): Session {
  const raw = safeGet(storage, FEED_SESSION_STORAGE_KEY);
  if (raw === null) return EMPTY_SESSION;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      (parsed as { version?: unknown }).version !== 1
    ) {
      return EMPTY_SESSION;
    }
    const { viewedIds, viewedAt, brandScores, memory } = parsed as {
      viewedIds?: unknown;
      viewedAt?: unknown;
      brandScores?: unknown;
      memory?: unknown;
    };
    const ids = Array.isArray(viewedIds)
      ? [
          ...new Set(
            viewedIds.filter((id): id is string => typeof id === "string"),
          ),
        ]
      : [];
    const dates = parseScores(viewedAt);
    const fresh: string[] = [];
    const freshAt: Record<string, number> = {};
    for (const id of ids) {
      const at = dates[id] ?? now;
      if (now - at >= REPEAT_AFTER_MS) continue;
      fresh.push(id);
      freshAt[id] = at;
    }
    return {
      viewedIds: fresh,
      viewedAt: freshAt,
      brandScores: parseScores(brandScores),
      memory: parseMemory(memory),
    };
  } catch {
    return EMPTY_SESSION;
  }
}

/** Only finite numbers under string keys; anything else reads as no scores. */
function parseScores(value: unknown): BrandScores {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return NO_SCORES;
  }
  const scores: Record<string, number> = {};
  for (const [key, score] of Object.entries(value)) {
    if (typeof score === "number" && Number.isFinite(score)) {
      scores[key] = score;
    }
  }
  return scores;
}

function writeSession(
  storage: KeyValueStorage | undefined,
  session: Session,
): void {
  const value: StoredSession = {
    version: 1,
    viewedIds: session.viewedIds,
    viewedAt: session.viewedAt,
    brandScores: { ...session.brandScores },
    memory: session.memory,
  };
  safeSet(storage, FEED_SESSION_STORAGE_KEY, JSON.stringify(value));
}

/** The saved progress (the cards decided less than repeatAfterDays ago), or empty progress. */
export function loadFeedProgress(
  storage: KeyValueStorage | undefined = browserStorage(),
  now: number = Date.now(),
): FeedProgress {
  const { viewedIds } = readSession(storage, now);
  return viewedIds.length === 0
    ? emptyProgress
    : { ...emptyProgress, viewedIds };
}

/**
 * Saves the viewed IDs; a new one is dated `now`. What is already stored (e.g. by another tab)
 * is kept, and IDs older than repeatAfterDays are dropped. A failed write is not an error for
 * the feed.
 */
export function saveFeedProgress(
  progress: FeedProgress,
  storage: KeyValueStorage | undefined = browserStorage(),
  now: number = Date.now(),
): void {
  const stored = readSession(storage, now);
  const viewedIds = [...new Set([...stored.viewedIds, ...progress.viewedIds])];
  if (viewedIds.length === stored.viewedIds.length) return;
  const viewedAt = { ...stored.viewedAt };
  for (const id of viewedIds) viewedAt[id] ??= now;
  writeSession(storage, { ...stored, viewedIds, viewedAt });
}

/** When each viewed card was decided (ms), only those of the last repeatAfterDays days. */
export function loadViewedAt(
  storage: KeyValueStorage | undefined = browserStorage(),
  now: number = Date.now(),
): Readonly<Record<string, number>> {
  return readSession(storage, now).viewedAt;
}

/**
 * Adds swipes known elsewhere (a buyer's, from the server): the later date of the two wins.
 * Returns the viewed IDs after the merge.
 */
export function mergeViewed(
  items: readonly { id: string; at: number }[],
  storage: KeyValueStorage | undefined = browserStorage(),
  now: number = Date.now(),
): string[] {
  const stored = readSession(storage, now);
  const viewedAt = { ...stored.viewedAt };
  for (const { id, at } of items) {
    if (now - at >= REPEAT_AFTER_MS) continue;
    viewedAt[id] = Math.max(viewedAt[id] ?? 0, at);
  }
  const viewedIds = [
    ...new Set([...stored.viewedIds, ...Object.keys(viewedAt)]),
  ];
  writeSession(storage, { ...stored, viewedIds, viewedAt });
  return viewedIds;
}

/**
 * «Повернути попередню» (ADR-0021): the card is not viewed any more. The only removal —
 * saveFeedProgress never forgets an ID (another tab's progress must survive).
 */
export function forgetViewed(
  cardId: string,
  storage: KeyValueStorage | undefined = browserStorage(),
): void {
  const stored = readSession(storage);
  if (!stored.viewedIds.includes(cardId)) return;
  const viewedAt = { ...stored.viewedAt };
  delete viewedAt[cardId];
  writeSession(storage, {
    ...stored,
    viewedIds: stored.viewedIds.filter((id) => id !== cardId),
    viewedAt,
  });
}

/** The saved brand scores (brandAffinity.ts), or none. */
export function loadBrandScores(
  storage: KeyValueStorage | undefined = browserStorage(),
): BrandScores {
  return readSession(storage).brandScores;
}

/** Replaces the saved brand scores; the viewed IDs stay as stored. */
export function saveBrandScores(
  scores: BrandScores,
  storage: KeyValueStorage | undefined = browserStorage(),
): void {
  writeSession(storage, { ...readSession(storage), brandScores: scores });
}

/** The saved swipe memory (swipeMemory.ts), or an empty one. */
export function loadSwipeMemory(
  storage: KeyValueStorage | undefined = browserStorage(),
): SwipeMemory {
  return readSession(storage).memory;
}

/** Replaces the saved swipe memory; the rest stays as stored. */
export function saveSwipeMemory(
  memory: SwipeMemory,
  storage: KeyValueStorage | undefined = browserStorage(),
): void {
  writeSession(storage, { ...readSession(storage), memory });
}
