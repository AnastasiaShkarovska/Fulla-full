import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { sortTexts } from "../messages.uk";
import { SortSelect } from "./SortSelect";

// «Сортування»: one native list for the filter panel and the search's toolbar.

const css = readFileSync(
  decodeURIComponent(
    new URL("./SortSelect.module.css", import.meta.url).pathname,
  ),
  "utf8",
);
const rule = (selector: string) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|\\n)${escaped} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";
};

describe("SortSelect", () => {
  it("a native <select> with a tied label, the value shown, a chevron that is decoration", () => {
    const html = renderToString(
      <SortSelect value="newest" onChange={() => undefined} />,
    );
    const id = /<select[^>]*id="([^"]+)"/.exec(html)?.[1];
    expect(html).toContain(`<label for="${id}"`);
    expect(html).toContain(">Сортування</label>");
    expect(html).toMatch(
      /<option value="newest" selected="">Спочатку нові<\/option>/,
    );
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).toContain('class="_stacked');
    expect(
      renderToString(
        <SortSelect
          layout="inline"
          value="newest"
          onChange={() => undefined}
        />,
      ),
    ).toContain('class="_inline');
  });

  it("the filter fields' look: grey frame, square corners, 16px text, 44px tall, own chevron", () => {
    const select = rule(".select");
    expect(select).toMatch(
      /border: var\(--border-width\) solid var\(--color-gray-border\);/,
    );
    expect(select).toMatch(/border-radius: 0;/);
    expect(select).toMatch(/font-size: var\(--font-size-md\);/);
    expect(select).toMatch(/min-height: var\(--icon-button-size\);/);
    expect(select).toMatch(/appearance: none;/);
    expect(select).toMatch(/width: 100%;/);
    expect(rule(".arrow")).toMatch(/pointer-events: none;/);
    expect(rule(".select:focus-visible")).toMatch(
      /outline: var\(--focus-ring-width\)/,
    );
  });

  it("stacked (panel): the label above the field; inline (search): beside it, full width on a phone", () => {
    expect(rule(".stacked")).toMatch(/flex-direction: column;/);
    expect(rule(".inline")).toMatch(/display: inline-flex;/);
    const phone = css.slice(css.indexOf("@media (max-width: 767px)"));
    expect(phone).toMatch(/\.inline \{\s*width: 100%;/);
  });

  it("the texts are the existing ones", () => {
    expect(sortTexts.label).toBe("Сортування");
  });
});
