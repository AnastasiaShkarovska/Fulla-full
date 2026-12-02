import { afterEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import {
  HEADER_FILTERS_BUTTON_ID,
  headerFilters,
  isOutsideFilters,
} from "./headerFilters";
import {
  HeaderFiltersButton,
  HeaderFiltersButtonView,
} from "./HeaderFiltersButton";

type AnyProps = Record<string, unknown> & { children?: ReactNode };
function elements(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<AnyProps>(node)) return [];
  return [node, ...elements(node.props.children)];
}

afterEach(() => headerFilters.reset());

describe("«Фільтри» in the header: the store", () => {
  it("has no button until a page with filters registers its panel", () => {
    expect(headerFilters.get().panelId).toBeNull();
    headerFilters.register("catalog-filters");
    expect(headerFilters.get()).toEqual({
      panelId: "catalog-filters",
      count: 0,
      open: false,
    });
  });

  it("a click opens the page's panel, a second click closes it", () => {
    headerFilters.register("catalog-filters");
    headerFilters.toggle();
    expect(headerFilters.get().open).toBe(true);
    headerFilters.toggle();
    expect(headerFilters.get().open).toBe(false);
  });

  it("does nothing without a page with filters", () => {
    headerFilters.toggle();
    expect(headerFilters.get().open).toBe(false);
  });

  it("keeps the count for the badge; leaving the page takes the button away", () => {
    headerFilters.register("catalog-filters");
    headerFilters.setCount(3);
    headerFilters.toggle();
    headerFilters.unregister("catalog-filters");
    expect(headerFilters.get()).toEqual({
      panelId: null,
      count: 0,
      open: false,
    });
  });

  it("an old page leaving after the new one came does not take the new one's button", () => {
    headerFilters.register("catalog-filters");
    headerFilters.register("feed-filters");
    headerFilters.unregister("catalog-filters");
    expect(headerFilters.get().panelId).toBe("feed-filters");
  });

  it("a new page starts with the panel closed", () => {
    headerFilters.register("catalog-filters");
    headerFilters.toggle();
    headerFilters.register("search-filters");
    expect(headerFilters.get().open).toBe(false);
  });

  it("a click outside the panel and the button counts as outside", () => {
    const inside = (selector: string): EventTarget =>
      ({
        closest: (query: string) => (query === selector ? {} : null),
      }) as unknown as EventTarget;
    expect(
      isOutsideFilters(inside("#catalog-filters"), "catalog-filters"),
    ).toBe(false);
    expect(
      isOutsideFilters(
        inside(`#${HEADER_FILTERS_BUTTON_ID}`),
        "catalog-filters",
      ),
    ).toBe(false);
    expect(isOutsideFilters(inside(".tile"), "catalog-filters")).toBe(true);
    expect(isOutsideFilters(null, "catalog-filters")).toBe(false);
  });
});

describe("«Фільтри» in the header: the button", () => {
  const view = (count: number, open = false, compact = false) =>
    renderToString(
      <HeaderFiltersButtonView
        panelId="catalog-filters"
        count={count}
        open={open}
        compact={compact}
        onToggle={() => {}}
      />,
    );

  it("is a disclosure for the page's panel, named «Фільтри»", () => {
    const markup = view(0);
    expect(markup).toContain(`id="${HEADER_FILTERS_BUTTON_ID}"`);
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain('aria-controls="catalog-filters"');
    expect(markup).toMatch(/>Фільтри<\/span>/);
    expect(markup).not.toContain("_badge");
    expect(view(0, true)).toContain('aria-expanded="true"');
  });

  it("shows the count of active filters as a small badge", () => {
    const markup = view(2);
    expect(markup).toMatch(/class="[^"]*_badge[^"]*" aria-hidden="true">2</);
    expect(markup).toContain(", активних фільтрів: 2");
  });

  it("the thin bar's button is marked compact (the icon only)", () => {
    expect(view(0, false, true)).toContain("data-compact");
    expect(view(0)).not.toContain("data-compact");
  });

  it("a click toggles", () => {
    const onToggle = vi.fn();
    const tree = HeaderFiltersButtonView({
      panelId: "p",
      count: 0,
      open: false,
      compact: false,
      onToggle,
    });
    const button = elements(tree)[0];
    (button?.props.onClick as () => void)();
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it("is not there on pages without filters", () => {
    expect(renderToString(<HeaderFiltersButton />)).toBe("");
  });

  it("named by aria-label (the icon alone on a phone), with the count when there is one", () => {
    expect(view(0)).toContain('aria-label="Фільтри"');
    expect(view(2)).toContain('aria-label="Фільтри, активних фільтрів: 2"');
  });

  it("the style of «Категорії»: gold text, no frame, a thin gold underline, a divider from 768px, existing tokens only", () => {
    const css = readFileSync(
      new URL("./HeaderFiltersButton.module.css", import.meta.url),
      "utf8",
    );
    expect(css).toContain("color: var(--color-gold);");
    expect(css).toContain(
      "color: color-mix(in srgb, var(--color-gold) 80%, var(--color-white));",
    );
    expect(css).not.toMatch(/border-color: var\(--color-gold/);
    expect(css).toMatch(
      /\.button\.button::after \{[^}]*bottom: var\(--space-1\);/,
    );
    expect(css).toMatch(
      /@media \(min-width: 768px\)[\s\S]*\.button\.button:not\(\[data-compact\]\)::before \{[^}]*width: var\(--border-width\);/,
    );
    expect(css).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });
});
