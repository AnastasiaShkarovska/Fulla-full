import { describe, expect, it, vi } from "vitest";
import { recordBrandClick } from "./brandClicks";

function memoryStorage(): Pick<Storage, "getItem" | "setItem"> {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

const TODAY = new Date("2026-12-02T10:00:00Z");
const TOMORROW = new Date("2026-12-03T10:00:00Z");

describe("recordBrandClick", () => {
  it("sends the first click on a brand and drops the repeats of the same day", () => {
    const storage = memoryStorage();
    const send = vi.fn(() => Promise.resolve());
    expect(
      recordBrandClick("Gunia Project", { storage, send, now: TODAY }),
    ).toBe(true);
    expect(
      recordBrandClick("gunia project", { storage, send, now: TODAY }),
    ).toBe(false);
    expect(
      recordBrandClick(" GUNIA PROJECT ", { storage, send, now: TODAY }),
    ).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ key: "Gunia Project" });
  });

  it("counts every brand once and the same brand again the next day", () => {
    const storage = memoryStorage();
    const send = vi.fn(() => Promise.resolve());
    recordBrandClick("a", { storage, send, now: TODAY });
    recordBrandClick("b", { storage, send, now: TODAY });
    recordBrandClick("a", { storage, send, now: TOMORROW });
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("sends every click when storage is missing or broken", () => {
    const send = vi.fn(() => Promise.resolve());
    recordBrandClick("a", { storage: null, send, now: TODAY });
    recordBrandClick("a", { storage: null, send, now: TODAY });
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    recordBrandClick("a", { storage: broken, send, now: TODAY });
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("never throws when the request fails", async () => {
    const send = vi.fn(() => Promise.reject(new Error("offline")));
    expect(() =>
      recordBrandClick("a", { storage: memoryStorage(), send, now: TODAY }),
    ).not.toThrow();
    await Promise.resolve();
  });

  it("ignores an empty brand", () => {
    const send = vi.fn(() => Promise.resolve());
    expect(
      recordBrandClick("  ", { storage: memoryStorage(), send, now: TODAY }),
    ).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });
});
