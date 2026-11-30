import { describe, expect, it } from "vitest";
import { brokenStorage, memoryStorage } from "../../shared/testStorage";
import { currentCard, emptyProgress, feedReducer, pendingCards } from "./queue";
import {
  FEED_SESSION_STORAGE_KEY,
  loadFeedProgress,
  saveFeedProgress,
} from "./session";

const feed = Array.from({ length: 5 }, (_, i) => ({ id: `card-${i + 1}` }));

describe("feed session (session.ts)", () => {
  it("saves and reads the viewed IDs", () => {
    const storage = memoryStorage();
    let progress = feedReducer(emptyProgress, { type: "skip", id: "card-1" });
    progress = feedReducer(progress, { type: "like", id: "card-2" });
    saveFeedProgress(progress, storage);

    expect(loadFeedProgress(storage)).toEqual({
      viewedIds: ["card-1", "card-2"],
      favoriteIds: [],
    });
  });

  it("starts empty when nothing is stored", () => {
    expect(loadFeedProgress(memoryStorage())).toEqual(emptyProgress);
  });

  it.each([
    ["broken JSON", "{not json"],
    ["another version", JSON.stringify({ version: 2, viewedIds: ["card-1"] })],
    ["no version", JSON.stringify({ viewedIds: ["card-1"] })],
    ["a foreign shape", JSON.stringify({ version: 1, viewedIds: "card-1" })],
    ["null", "null"],
  ])("reads %s as empty progress", (_, raw) => {
    const storage = memoryStorage();
    storage.setItem(FEED_SESSION_STORAGE_KEY, raw);
    expect(loadFeedProgress(storage)).toEqual(emptyProgress);
  });

  it("drops non-string IDs and duplicates", () => {
    const storage = memoryStorage();
    storage.setItem(
      FEED_SESSION_STORAGE_KEY,
      JSON.stringify({ version: 1, viewedIds: ["a", 1, null, "a", "b"] }),
    );
    expect(loadFeedProgress(storage).viewedIds).toEqual(["a", "b"]);
  });

  it("works without an error when localStorage is blocked or missing", () => {
    const progress = feedReducer(emptyProgress, { type: "skip", id: "card-1" });
    expect(() => saveFeedProgress(progress, brokenStorage())).not.toThrow();
    expect(loadFeedProgress(brokenStorage())).toEqual(emptyProgress);
    expect(() => saveFeedProgress(progress, undefined)).not.toThrow();
    expect(loadFeedProgress(undefined)).toEqual(emptyProgress);
  });

  it("keeps IDs saved by another tab", () => {
    const storage = memoryStorage();
    saveFeedProgress(
      feedReducer(emptyProgress, { type: "skip", id: "card-1" }),
      storage,
    );
    saveFeedProgress(
      feedReducer(emptyProgress, { type: "skip", id: "card-3" }),
      storage,
    );
    expect(loadFeedProgress(storage).viewedIds).toEqual(["card-1", "card-3"]);
  });

  it("viewed cards stay out of the queue after the page is mounted again", () => {
    const storage = memoryStorage();
    // First visit: like №1, skip №2 and №3; every step is saved, like FeedPage does.
    let progress = loadFeedProgress(storage);
    for (const action of [
      { type: "like", id: "card-1" },
      { type: "skip", id: "card-2" },
      { type: "skip", id: "card-3" },
    ] as const) {
      progress = feedReducer(progress, action);
      saveFeedProgress(progress, storage);
    }

    // Back on /feed: a new state, read from the same storage.
    const remounted = loadFeedProgress(storage);
    expect(pendingCards(feed, remounted).map((c) => c.id)).toEqual([
      "card-4",
      "card-5",
    ]);
    expect(currentCard(feed, remounted)?.id).toBe("card-4");
    // A second decision on a viewed card is still ignored after the reload (US-10 S2).
    expect(feedReducer(remounted, { type: "like", id: "card-2" })).toBe(
      remounted,
    );
  });
});
