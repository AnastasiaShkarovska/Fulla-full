import { describe, expect, it } from "vitest";
import {
  HERO_PHOTO_FADE_SHARE,
  heroCoverDistance,
  heroFoldProgress,
  heroPhotoFadeDistance,
} from "./heroFold";

describe("heroPhotoFadeDistance: the photo is gone before anything covers it", () => {
  it("is 0.4 of the banner's height when the content is still far below", () => {
    expect(HERO_PHOTO_FADE_SHARE).toBe(0.4);
    // Banner 500px; the content reaches its bottom edge only after 300px of scroll.
    expect(heroPhotoFadeDistance(500, 800)).toBe(200);
  });

  it("is shorter when the content would overlap the banner sooner", () => {
    // Overlap starts after 120px: the photo must be transparent by then.
    expect(heroPhotoFadeDistance(500, 620)).toBe(120);
    expect(heroFoldProgress(120, heroPhotoFadeDistance(500, 620))).toBe(1);
  });

  it("falls back to the plain share when the content overlaps from the start", () => {
    expect(heroPhotoFadeDistance(500, 400)).toBe(200);
    expect(heroPhotoFadeDistance(0, 400)).toBe(0);
    expect(heroPhotoFadeDistance(500, Number.NaN)).toBe(200);
  });
});

describe("heroCoverDistance: how far to scroll until the content covers the banner", () => {
  it("is the content's top minus the line where the banner sticks", () => {
    // Banner sticks 48px from the top (compact header); content starts at 620px.
    expect(heroCoverDistance(620, 48)).toBe(572);
  });

  it("is never negative and survives a missing measurement", () => {
    expect(heroCoverDistance(20, 48)).toBe(0);
    expect(heroCoverDistance(Number.NaN, 48)).toBe(0);
  });
});

describe("heroFoldProgress: the banner fades with the scroll position", () => {
  const distance = 500;

  it("goes from 0 at the top to 1 when the banner is covered", () => {
    expect(heroFoldProgress(0, distance)).toBe(0);
    expect(heroFoldProgress(250, distance)).toBe(0.5);
    expect(heroFoldProgress(500, distance)).toBe(1);
  });

  it("follows the scroll both ways, without jumps", () => {
    const down = [0, 100, 200, 300].map((y) => heroFoldProgress(y, distance));
    expect(down).toEqual([0, 0.2, 0.4, 0.6]);
    expect(heroFoldProgress(200, distance)).toBe(0.4);
  });

  it("is clamped: overscroll at the top, far below the banner, no size yet", () => {
    expect(heroFoldProgress(-80, distance)).toBe(0);
    expect(heroFoldProgress(5000, distance)).toBe(1);
    expect(heroFoldProgress(100, 0)).toBe(0);
    expect(heroFoldProgress(Number.NaN, distance)).toBe(0);
  });
});
