import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { getFeedPage } from "../api/client";
import type { FeedCard, FeedResponse } from "../api/types";

/**
 * The feed as one cached query for /, /feed and «Вподобане» (api.md §2.2 «Feed pages»). The
 * server gives it in pages; the first one is small, so the first cards show at once, and the
 * rest come in the background, one page at a time, merged by ID.
 */
export const feedQueryKey = ["feed"] as const;

/** The first page: enough for the first screens of the catalogue and the swipe queue. */
export const FIRST_PAGE = 120;
/** Every next page (the server's maximum). */
export const NEXT_PAGE = 1000;
/**
 * A read of the whole feed is fresh for a minute: a focus within it does not read it again
 * (with thousands of cards that is several requests).
 */
export const FEED_STALE_MS = 60_000;

/** The cards of `next` appended to `items`, each ID once (a later copy replaces the earlier). */
export function mergeById(
  items: readonly FeedCard[],
  next: readonly FeedCard[],
): FeedCard[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  for (const card of next) byId.set(card.id, card);
  return [...byId.values()];
}

/**
 * Reads every page. On the first read each page is put into the cache as it arrives
 * (`complete: false`), so the pages render progressively; a later read (a refetch) keeps the
 * cards on screen and replaces them once, at the end.
 *
 * The end is a page without a next cursor — also when the field is missing (a server older
 * than the feed pages answers `{ items }` only; reading that as "more to come" asked for the
 * feed again and again and left «Завантажуємо каталог: 130 з 130…» on screen) — or a page that
 * adds no new card (a cursor that never moves can't loop).
 */
export async function loadFeed(client: QueryClient): Promise<FeedResponse> {
  const progressive = client.getQueryData(feedQueryKey) === undefined;
  let items: FeedCard[] = [];
  let cursor: string | null = null;
  let total: number;
  let first = true;
  do {
    const page = await getFeedPage(cursor, first ? FIRST_PAGE : NEXT_PAGE);
    const before = items.length;
    first = false;
    items = mergeById(items, page.items);
    cursor = page.nextCursor ?? null;
    if (items.length === before) cursor = null;
    total = typeof page.total === "number" ? page.total : items.length;
    if (progressive && cursor !== null) {
      client.setQueryData<FeedResponse>(feedQueryKey, {
        items,
        total,
        complete: false,
      });
    }
  } while (cursor !== null);
  return { items, total, complete: true };
}

/**
 * The feed query of every page that shows cards. `enabled: false` reads only what is cached
 * (the header's category menu asks for the feed only once it is opened).
 */
export function useFeed({ enabled = true }: { enabled?: boolean } = {}) {
  const client = useQueryClient();
  return useQuery({
    queryKey: feedQueryKey,
    queryFn: () => loadFeed(client),
    staleTime: FEED_STALE_MS,
    enabled,
  });
}

/** True while more pages of the feed are on their way. */
export function isFeedLoading(data: FeedResponse | undefined): boolean {
  return data?.complete === false;
}
