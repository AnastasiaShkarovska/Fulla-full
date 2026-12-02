import { describe, expect, it } from "vitest";
import { HERO_FOLD_SHARE, heroFoldProgress } from "./heroFold";

describe("heroFoldProgress: the hero folds with the scroll position", () => {
  const height = 500;
  const distance = height * HERO_FOLD_SHARE;

  it("is fully folded after ~60% of the banner's height", () => {
    expect(HERO_FOLD_SHARE).toBe(0.6);
    expect(heroFoldProgress(0, distance)).toBe(0);
    expect(heroFoldProgress(150, distance)).toBe(0.5);
    expect(heroFoldProgress(300, distance)).toBe(1);
  });

  it("follows the scroll both ways, without jumps", () => {
    const down = [0, 60, 120, 180].map((y) => heroFoldProgress(y, distance));
    expect(down).toEqual([0, 0.2, 0.4, 0.6]);
    expect(heroFoldProgress(120, distance)).toBe(0.4);
  });

  it("is clamped: overscroll at the top, far below the banner, no size yet", () => {
    expect(heroFoldProgress(-80, distance)).toBe(0);
    expect(heroFoldProgress(5000, distance)).toBe(1);
    expect(heroFoldProgress(100, 0)).toBe(0);
    expect(heroFoldProgress(Number.NaN, distance)).toBe(0);
  });
});
