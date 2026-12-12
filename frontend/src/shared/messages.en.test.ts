import { describe, expect, it } from "vitest";
import * as en from "./messages.en";
import * as uk from "./messages.uk";

/** Cyrillic letters: none may be left in the English texts. */
const CYRILLIC = /[Ѐ-ӿ]/;

type Leaf = { path: string; value: unknown };

function leaves(value: unknown, path: string, out: Leaf[] = []): Leaf[] {
  if (value !== null && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      leaves(child, `${path}.${key}`, out);
    }
  } else {
    out.push({ path, value });
  }
  return out;
}

/** The results of a text function for a few counts (1 item / 2 items / 5 items / 21 items). */
function sample(fn: (...args: never[]) => unknown, args: number): unknown[] {
  const results: unknown[] = [];
  for (const n of [0, 1, 2, 5, 21]) {
    const call = fn as (...a: unknown[]) => unknown;
    try {
      results.push(call(...Array.from({ length: args }, () => n)));
    } catch {
      // A function that needs other arguments (an object, a list): checked by its own page tests.
    }
  }
  return results;
}

describe("messages.en.ts mirrors messages.uk.ts", () => {
  it("has the same exports", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(uk).sort());
  });

  it("has the same keys everywhere and functions where Ukrainian has functions", () => {
    const ukLeaves = leaves(uk, "uk");
    const enLeaves = leaves(en, "uk");
    expect(enLeaves.map((leaf) => leaf.path)).toEqual(
      ukLeaves.map((leaf) => leaf.path),
    );
    const enByPath = new Map(enLeaves.map((leaf) => [leaf.path, leaf.value]));
    for (const leaf of ukLeaves) {
      expect(typeof enByPath.get(leaf.path), leaf.path).toBe(typeof leaf.value);
    }
  });

  it("has no Cyrillic left in the English texts", () => {
    const left = leaves(en, "en")
      .filter(
        (leaf) => typeof leaf.value === "string" && CYRILLIC.test(leaf.value),
      )
      .map((leaf) => leaf.path);
    expect(left).toEqual([]);
  });

  it("text functions return English strings for several numbers", () => {
    for (const leaf of leaves(en, "en")) {
      if (typeof leaf.value !== "function") continue;
      const fn = leaf.value as (...args: never[]) => unknown;
      for (const result of sample(fn, fn.length)) {
        if (typeof result !== "string") continue;
        expect(CYRILLIC.test(result), `${leaf.path} → ${result}`).toBe(false);
      }
    }
  });

  it("counts with English plurals", () => {
    expect(en.productsCount(1)).toMatch(/^1 \w+$/);
    expect(en.productsCount(2)).not.toBe(en.productsCount(1).replace("1", "2"));
    expect(en.pluralUk(1, ["item", "items", "items"])).toBe("item");
    expect(en.pluralUk(21, ["item", "items", "items"])).toBe("items");
  });
});
