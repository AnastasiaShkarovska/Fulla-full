import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api/client";
import { createAvatarSaver, staleBackendHint } from "./avatarSaver";

/** A PUT that answers only when the test says so. */
function controlledPut() {
  const calls: {
    itemIds: string[];
    resolve: () => void;
    reject: () => void;
  }[] = [];
  const put = vi.fn(
    (itemIds: string[]) =>
      new Promise<{ itemIds: string[] }>((resolve, reject) => {
        calls.push({
          itemIds,
          resolve: () => resolve({ itemIds }),
          reject: () => reject(new Error("boom")),
        });
      }),
  );
  return { put, calls };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("saving the worn set: one request at a time, the latest state wins", () => {
  it("fast clicks: the one in flight finishes, then only the newest set is sent", async () => {
    const { put, calls } = controlledPut();
    const onSaved = vi.fn();
    const saver = createAvatarSaver({ put, onSaved, onFailed: vi.fn() });

    saver.save(["beanie-hat"]);
    saver.save(["sunglasses", "beanie-hat"]);
    saver.save(["beanie-hat"]); // the glasses taken off again
    saver.save(["sunglasses", "beanie-hat"]);
    expect(put).toHaveBeenCalledTimes(1);

    calls[0]?.resolve();
    await tick();
    // the answer of the first request is not applied: a newer set is waiting
    expect(onSaved).not.toHaveBeenCalled();
    expect(put).toHaveBeenCalledTimes(2);
    expect(calls[1]?.itemIds).toEqual(["sunglasses", "beanie-hat"]);

    calls[1]?.resolve();
    await saver.idle();
    expect(onSaved).toHaveBeenCalledOnce();
    expect(onSaved).toHaveBeenCalledWith(["sunglasses", "beanie-hat"]);
  });

  it("a failed request is reported and the waiting sets are dropped", async () => {
    const { put, calls } = controlledPut();
    const onFailed = vi.fn();
    const onSaved = vi.fn();
    const saver = createAvatarSaver({ put, onSaved, onFailed });

    saver.save(["sunglasses"]);
    saver.save(["sunglasses", "crown"]);
    calls[0]?.reject();
    await saver.idle();
    expect(onFailed).toHaveBeenCalledOnce();
    expect(onSaved).not.toHaveBeenCalled();
    expect(put).toHaveBeenCalledTimes(1);

    // the next click saves normally again
    saver.save(["crown"]);
    calls[1]?.resolve();
    await saver.idle();
    expect(onSaved).toHaveBeenCalledWith(["crown"]);
  });
});

describe("a backend older than the page (2026-11-30: every save failed)", () => {
  it("PUT answered 404 NOT_FOUND: the save fails, nothing is applied, the dev hint names the cause", async () => {
    const notFound = new ApiError(404, "NOT_FOUND");
    const onSaved = vi.fn();
    const onFailed = vi.fn();
    const saver = createAvatarSaver({
      put: () => Promise.reject(notFound),
      onSaved,
      onFailed,
    });

    saver.save(["sunglasses"]);
    await saver.idle();

    expect(onSaved).not.toHaveBeenCalled();
    expect(onFailed).toHaveBeenCalledWith(notFound);
    expect(staleBackendHint(notFound)).toMatch(/npm run dev/);
    expect(staleBackendHint(notFound)).toMatch(/V20261208_1200/);
  });

  it("a 400 on itemIds (an item the running backend does not know) gets the restart hint", () => {
    const unknownItem = new ApiError(400, "VALIDATION_FAILED", {
      itemIds: "VALIDATION_FAILED",
    });
    expect(staleBackendHint(unknownItem)).toMatch(/AvatarCatalog\.java/);
    expect(staleBackendHint(unknownItem)).toMatch(/npm run dev/);
  });

  it("other failures get no such hint", () => {
    expect(staleBackendHint(new ApiError(400, "VALIDATION_FAILED"))).toBeNull();
    expect(staleBackendHint(new ApiError(404, "UNAUTHENTICATED"))).toBeNull();
    expect(staleBackendHint(new TypeError("fetch failed"))).toBeNull();
  });
});
