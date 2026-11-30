/**
 * The buyer's feed state in this browser (CLAUDE.md §3, INV-05), under one versioned
 * localStorage key:
 * - `viewedIds`: cards already liked or skipped, so a viewed card never comes back — not after
 *   visiting another page, reloading the tab or changing the filters;
 * - `brandScores`: the taste per brand (brandAffinity.ts), optional (older data has none).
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
import { emptyProgress, type FeedProgress } from "./queue";

export const FEED_SESSION_STORAGE_KEY = "fulla.feedSession.v1";

interface StoredSession {
  version: 1;
  viewedIds: string[];
  brandScores?: Record<string, number>;
}

interface Session {
  viewedIds: string[];
  brandScores: BrandScores;
}

const EMPTY_SESSION: Session = { viewedIds: [], brandScores: NO_SCORES };

function readSession(storage: KeyValueStorage | undefined): Session {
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
    const { viewedIds, brandScores } = parsed as {
      viewedIds?: unknown;
      brandScores?: unknown;
    };
    return {
      viewedIds: Array.isArray(viewedIds)
        ? [
            ...new Set(
              viewedIds.filter((id): id is string => typeof id === "string"),
            ),
          ]
        : [],
      brandScores: parseScores(brandScores),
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
    brandScores: { ...session.brandScores },
  };
  safeSet(storage, FEED_SESSION_STORAGE_KEY, JSON.stringify(value));
}

/** The saved progress, or empty progress when nothing usable is stored. */
export function loadFeedProgress(
  storage: KeyValueStorage | undefined = browserStorage(),
): FeedProgress {
  const { viewedIds } = readSession(storage);
  return viewedIds.length === 0
    ? emptyProgress
    : { ...emptyProgress, viewedIds };
}

/**
 * Saves the viewed IDs. What is already stored (e.g. by another tab) is kept: the set only
 * grows, like the progress itself. A failed write is not an error for the feed.
 */
export function saveFeedProgress(
  progress: FeedProgress,
  storage: KeyValueStorage | undefined = browserStorage(),
): void {
  const stored = readSession(storage);
  const viewedIds = [...new Set([...stored.viewedIds, ...progress.viewedIds])];
  if (viewedIds.length === stored.viewedIds.length) return;
  writeSession(storage, { ...stored, viewedIds });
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
  writeSession(storage, {
    ...stored,
    viewedIds: stored.viewedIds.filter((id) => id !== cardId),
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
