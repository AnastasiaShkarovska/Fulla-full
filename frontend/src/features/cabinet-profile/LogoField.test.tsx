import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { messages } from "../../shared/messages.uk";
import { LogoField, logoFileProblem } from "./LogoField";

const file = (type: string, size: number) =>
  new File([new Uint8Array(size)], "logo", { type });

describe("«Логотип» of the brand profile", () => {
  it("shows the saved logo with «Прибрати логотип»", () => {
    const markup = renderToString(
      <LogoField
        currentUrl="/api/images/abc"
        choice={{ kind: "keep" }}
        onChange={() => {}}
      />,
    );
    expect(markup).toContain('for="logo-file"');
    expect(markup).toContain("Логотип");
    expect(markup).toMatch(/<img[^>]*src="\/api\/images\/abc"/);
    expect(markup).toContain("Прибрати логотип");
    expect(markup).toContain('accept="image/png,image/jpeg,image/webp"');
  });

  it("without a logo, or after «Прибрати», shows «Немає» and no remove button", () => {
    for (const [url, choice] of [
      [null, { kind: "keep" }],
      ["/api/images/abc", { kind: "remove" }],
    ] as const) {
      const markup = renderToString(
        <LogoField currentUrl={url} choice={choice} onChange={() => {}} />,
      );
      expect(markup).not.toContain("<img");
      expect(markup).toContain("Немає");
      expect(markup).not.toContain("Прибрати логотип");
    }
  });

  it("refuses what the server would refuse: type and size", () => {
    expect(logoFileProblem(file("image/png", 10))).toBeNull();
    expect(logoFileProblem(file("image/webp", 5 * 1024 * 1024))).toBeNull();
    expect(logoFileProblem(file("image/svg+xml", 10))).toBe(
      messages.IMAGE_INVALID,
    );
    expect(logoFileProblem(file("image/png", 5 * 1024 * 1024 + 1))).toBe(
      messages.IMAGE_INVALID,
    );
    expect(logoFileProblem(file("image/png", 0))).toBe(messages.IMAGE_INVALID);
  });
});
