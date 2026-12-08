import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { PageHeading, rowFits } from "./PageHeading";

// The row above /cart and /checkout: «← Назад» on the left, the h1 in the middle of the page;
// the link above the title whenever the row does not fit.

const css = readFileSync(
  "src/shared/PageHeading/PageHeading.module.css",
  "utf8",
);

/** The rules of one selector (the first block, or the one inside `media`). */
function rule(selector: string, media?: string): string {
  const from = media === undefined ? css : css.slice(css.indexOf(media));
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return (
    new RegExp(`(^|\\n)\\s*${escaped} \\{([^}]*)\\}`).exec(from)?.[2] ?? ""
  );
}

const html = renderToString(
  <MemoryRouter>
    <PageHeading
      backTo="/cart"
      backLabel="Повернутися до кошика"
      title="Оформлення замовлення"
      titleId="t"
    />
  </MemoryRouter>,
);

describe("PageHeading", () => {
  it("a link with a thin chevron SVG and its text, then the h1", () => {
    expect(html).toMatch(
      /^<div class="[^"]*_head_[^"]*"><a [^>]*href="\/cart"[^>]*><svg[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg><span>Повернутися до кошика<\/span><\/a><h1 id="t" class="[^"]*_title_[^"]*">Оформлення замовлення<\/h1><\/div>$/,
    );
    expect(html).toContain('d="M15 5l-7 7 7 7"');
    expect(html).not.toMatch(/[←‹]/);
    // Not measured yet (the server, the tests): stacked, never overlapping.
    expect(html).not.toContain("data-stacked");
  });

  it("one row only if the title fits in the middle with the link's room on both sides", () => {
    // link 240 + gap 16 on each side.
    expect(rowFits(1000, 240, 488)).toBe(true);
    expect(rowFits(1000, 240, 489)).toBe(false);
    // «Кошик» on a laptop; «Оформлення замовлення» (~690px) at 1024.
    expect(rowFits(1088, 240, 150)).toBe(true);
    expect(rowFits(960, 240, 690)).toBe(false);
  });

  it("stacked: the link above, the title centred across; the row: 1fr auto 1fr, the title in the middle column", () => {
    expect(rule(".head")).toMatch(
      /flex-direction: column;\s*align-items: flex-start;/,
    );
    expect(rule(".title")).toMatch(/text-align: center;/);
    expect(rule(".title")).toMatch(/align-self: stretch;/);
    // Never cut.
    expect(rule(".title")).not.toMatch(/overflow: hidden|text-overflow|nowrap/);
    expect(rule('.head[data-stacked="false"]')).toMatch(
      /display: grid;\s*grid-template-columns: 1fr auto 1fr;/,
    );
    expect(rule('.head[data-stacked="false"] .title')).toMatch(
      /grid-column: 2;/,
    );
    expect(rule(".back,\n.back:visited")).toMatch(/padding: 0;/);
  });

  it("quiet: no frame or fill, text colour, uppercase, ≥ 44px; hover underlines and moves the arrow 4px", () => {
    const back = rule(".back,\n.back:visited");
    expect(back).toMatch(/min-height: 44px;/);
    expect(back).toMatch(/color: var\(--color-text\);/);
    expect(back).toMatch(/text-transform: uppercase;/);
    expect(back).toMatch(/letter-spacing: var\(--letter-spacing-wide\);/);
    expect(back).toMatch(/font-size: var\(--font-size-sm\);/);
    expect(back).not.toMatch(/border:|background/);
    expect(rule(".back:hover")).toMatch(/text-decoration: underline;/);
    expect(rule(".back:hover .backIcon")).toMatch(
      /transform: translateX\(-4px\);/,
    );
    expect(rule(".backIcon")).toMatch(/transition: transform 150ms ease;/);
    expect(
      rule(".backIcon", "@media (prefers-reduced-motion: reduce)"),
    ).toMatch(/transition: none;/);
    expect(rule(".back:focus-visible")).toMatch(
      /outline: var\(--focus-ring-width\) solid var\(--color-accent\);/,
    );
  });
});
