import { afterEach, describe, expect, it, vi } from "vitest";
import { LANGUAGE_STORAGE_KEY } from "./language";
import * as en from "./messages.en";
import * as uk from "./messages.uk";

/** A localStorage holding `language` (or nothing), as the browser has it when the app loads. */
function storageWith(language: string | null): Storage {
  const data = new Map<string, string>();
  if (language !== null) data.set(LANGUAGE_STORAGE_KEY, language);
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, value),
  };
}

async function loadMessages(language: string | null) {
  vi.resetModules();
  vi.stubGlobal("localStorage", storageWith(language));
  return import("./messages");
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("shared/messages.ts picks the language once when the app loads", () => {
  it("EN saved → the English texts", async () => {
    const messages = await loadMessages("EN");
    expect(messages.feedTexts.title).toBe(en.feedTexts.title);
    expect(messages.messages).toEqual(en.messages);
    expect(messages.productsCount(2)).toBe(en.productsCount(2));
  });

  it("UA saved → the Ukrainian texts", async () => {
    const messages = await loadMessages("UA");
    expect(messages.feedTexts.title).toBe(uk.feedTexts.title);
    expect(messages.messages).toEqual(uk.messages);
  });

  it("nothing saved → Ukrainian", async () => {
    const messages = await loadMessages(null);
    expect(messages.feedTexts.title).toBe(uk.feedTexts.title);
    expect(messages.messages).toEqual(uk.messages);
    expect(messages.errorText("NOT_FOUND")).toBe(uk.errorText("NOT_FOUND"));
  });

  it("formats prices by language: «2400 грн» / «2,400 UAH»", async () => {
    const { formatPriceIn } = await import("./price");
    expect(formatPriceIn(2400, "UA")).toBe("2400 грн");
    expect(formatPriceIn(2400, "EN")).toBe("2,400 UAH");
  });
});
