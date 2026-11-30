import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isAccountPath, layoutClassName } from "./Layout";

const indexCss = readFileSync(
  decodeURIComponent(new URL("../index.css", import.meta.url).pathname),
  "utf8",
);

describe("/account pages are tall enough for the header to fold (like the home page)", () => {
  it("/account and every page inside it get layout--account", () => {
    for (const path of [
      "/account",
      "/account/profile",
      "/account/hedgehog",
      "/account/preferences",
    ]) {
      expect(isAccountPath(path)).toBe(true);
      expect(layoutClassName(path, true)).toBe(
        "layout layout--wide layout--account",
      );
    }
    expect(isAccountPath("/accounting")).toBe(false);
    expect(layoutClassName("/", true)).toBe("layout layout--wide");
    expect(layoutClassName("/about", false)).toBe("layout");
  });

  it("their main area is at least one screen tall, so the page scrolls past the header", () => {
    expect(indexCss).toMatch(
      /\.layout--account \.layout-main \{\s*min-height: 100dvh;\s*\}/,
    );
  });
});
