import { describe, expect, it, vi } from "vitest";
import { createAvatarSaver } from "./avatarSaver";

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
    saver.save(["scarf", "beanie-hat"]);
    saver.save(["beanie-hat"]); // the scarf taken off again
    saver.save(["scarf", "beanie-hat"]);
    expect(put).toHaveBeenCalledTimes(1);

    calls[0]?.resolve();
    await tick();
    // the answer of the first request is not applied: a newer set is waiting
    expect(onSaved).not.toHaveBeenCalled();
    expect(put).toHaveBeenCalledTimes(2);
    expect(calls[1]?.itemIds).toEqual(["scarf", "beanie-hat"]);

    calls[1]?.resolve();
    await saver.idle();
    expect(onSaved).toHaveBeenCalledOnce();
    expect(onSaved).toHaveBeenCalledWith(["scarf", "beanie-hat"]);
  });

  it("a failed request is reported and the waiting sets are dropped", async () => {
    const { put, calls } = controlledPut();
    const onFailed = vi.fn();
    const onSaved = vi.fn();
    const saver = createAvatarSaver({ put, onSaved, onFailed });

    saver.save(["scarf"]);
    saver.save(["scarf", "hoodie-bear"]);
    calls[0]?.reject();
    await saver.idle();
    expect(onFailed).toHaveBeenCalledOnce();
    expect(onSaved).not.toHaveBeenCalled();
    expect(put).toHaveBeenCalledTimes(1);

    // the next click saves normally again
    saver.save(["hoodie-bear"]);
    calls[1]?.resolve();
    await saver.idle();
    expect(onSaved).toHaveBeenCalledWith(["hoodie-bear"]);
  });
});
