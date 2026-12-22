import { afterEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import {
  FILTERS_BAR_ATTRIBUTE,
  FILTERS_BUTTON_ID,
  closeFiltersOnEscape,
  headerFilters,
  isOutsideFilters,
} from "./headerFilters";
import { FiltersBar, FiltersBarView } from "./FiltersBar/FiltersBar";

type AnyProps = Record<string, unknown> & { children?: ReactNode };
function elements(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<AnyProps>(node)) return [];
  return [node, ...elements(node.props.children)];
}

afterEach(() => headerFilters.reset());

describe("«Фільтри»: the store of the page's panel", () => {
  it("has no panel until a page with filters registers one", () => {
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

  it("keeps the count for «Фільтри · N»; leaving the page takes the panel away", () => {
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

  it("an old page leaving after the new one came does not take the new one's panel", () => {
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

  it("a quick chip opens the panel and keeps it open; nothing without a page", () => {
    headerFilters.open();
    expect(headerFilters.get().open).toBe(false);
    headerFilters.register("catalog-filters");
    headerFilters.open();
    headerFilters.open();
    expect(headerFilters.get().open).toBe(true);
  });

  it("a click outside the panel and the row of chips counts as outside", () => {
    const inside = (selector: string): EventTarget =>
      ({
        closest: (query: string) => (query === selector ? {} : null),
      }) as unknown as EventTarget;
    expect(
      isOutsideFilters(inside("#catalog-filters"), "catalog-filters"),
    ).toBe(false);
    expect(
      isOutsideFilters(inside(`[${FILTERS_BAR_ATTRIBUTE}]`), "catalog-filters"),
    ).toBe(false);
    expect(isOutsideFilters(inside(".tile"), "catalog-filters")).toBe(true);
    expect(isOutsideFilters(null, "catalog-filters")).toBe(false);
  });
});

describe("the row over a page (shared/FiltersBar): only «Фільтри · N»", () => {
  const view = (count: number, open = false) =>
    renderToString(
      <FiltersBarView
        panelId="catalog-filters"
        count={count}
        open={open}
        onToggle={() => {}}
      />,
    );
  const chips = (markup: string) =>
    [...markup.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) =>
      (m[1] ?? "").replace(/<[^>]+>/g, ""),
    );

  it("one button «Фільтри» in a named row; no quick chips «Розмір», «Колір», «Ціна», «Бренд»", () => {
    const markup = view(0);
    expect(chips(markup)).toEqual(["Фільтри"]);
    for (const chip of ["Розмір", "Колір", "Ціна", "Бренд"]) {
      expect(markup).not.toContain(chip);
    }
    expect(markup).toMatch(
      /^<div data-filters-bar="" role="group" aria-label="Швидкі фільтри"/,
    );
    const source = readFileSync("src/shared/FiltersBar/FiltersBar.tsx", "utf8");
    expect(source).not.toMatch(/FILTER_SECTIONS|openFilterSection|onSection/);
  });

  it("«Фільтри» with N in a gold circle when filters are on, no number at 0", () => {
    expect(chips(view(3))[0]).toBe("Фільтри3");
    expect(view(3)).toMatch(
      /<span>Фільтри<\/span><span class="[^"]*_badge_[^"]*" aria-hidden="true" data-filters-count="">3<\/span><\/button>/,
    );
    expect(view(0)).not.toContain("data-filters-count");
    expect(view(3)).toContain('aria-label="Фільтри, активних фільтрів: 3"');
    expect(view(0)).toContain('aria-label="Фільтри"');
  });

  it("«Фільтри» is the panel's disclosure with the id the focus comes back to", () => {
    const markup = view(0);
    const first = /<button[^>]*>/.exec(markup)?.[0] ?? "";
    expect(first).toContain(`id="${FILTERS_BUTTON_ID}"`);
    expect(first).toContain('aria-expanded="false"');
    expect(first).toContain('aria-controls="catalog-filters"');
    expect(first).toContain("data-active");
    expect(/<button[^>]*>/.exec(view(0, true))?.[0]).toContain(
      'aria-expanded="true"',
    );
  });

  it("«Фільтри» toggles the panel", () => {
    const onToggle = vi.fn();
    const tree = FiltersBarView({
      panelId: "p",
      count: 0,
      open: false,
      onToggle,
    });
    const buttons = elements(tree).filter((el) => el.type === "button");
    expect(buttons).toHaveLength(1);
    (buttons[0]?.props.onClick as () => void)();
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it("is rendered by the page itself, with the panel closed at first", () => {
    const markup = renderToString(
      <FiltersBar panelId="search-filters" count={2} />,
    );
    expect(markup).toContain('aria-controls="search-filters"');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain('data-filters-count="">2<');
  });

  it("Esc closes the panel and the focus goes back to «Фільтри»; other keys do nothing", () => {
    headerFilters.register("catalog-filters");
    headerFilters.toggle();
    const button = { focus: vi.fn() };
    vi.stubGlobal("document", {
      getElementById: (id: string) =>
        id === FILTERS_BUTTON_ID ? button : null,
    });
    expect(closeFiltersOnEscape("Enter")).toBe(false);
    expect(headerFilters.get().open).toBe(true);
    expect(button.focus).not.toHaveBeenCalled();
    expect(closeFiltersOnEscape("Escape")).toBe(true);
    expect(headerFilters.get().open).toBe(false);
    expect(button.focus).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  it("the panel keeps its groups: size, colour, price, brand (features/catalog/FilterPanel)", () => {
    const panel = readFileSync("src/features/catalog/FilterPanel.tsx", "utf8");
    for (const section of ["size", "color", "price", "brand"]) {
      expect(panel).toContain(`id={\`\${id}-${section}\`}`);
    }
  });

  it("the look: a transparent pill with a bold gold frame at the right, dark text, a gold N, tokens only", () => {
    const css = readFileSync(
      "src/shared/FiltersBar/FiltersBar.module.css",
      "utf8",
    );
    expect(css).toMatch(
      /\.bar \{[^}]*flex-wrap: nowrap;[^}]*overflow-x: auto;/,
    );
    expect(css).toMatch(
      /\.chip\.chip \{[^}]*border-radius: var\(--radius-pill\);/,
    );
    expect(css).toMatch(/\.bar \{[^}]*justify-content: flex-end;/);
    expect(css).toMatch(
      /\.chip\.chip \{[^}]*border: 2px solid var\(--filters-button-border\);[^}]*background-color: transparent;[^}]*color: var\(--filters-button-text\);/,
    );
    // Hover and the open panel: the same light grey fill.
    expect(css).toMatch(
      /\.chip\.chip:hover:not\(:disabled\),\s*\.chip\.chip\[aria-expanded="true"\] \{[^}]*background-color: var\(--filters-button-hover\);/,
    );
    expect(css).toMatch(
      /\.chip\.chip:focus-visible \{[^}]*outline: var\(--focus-ring-width\) solid var\(--filters-button-border\);/,
    );
    expect(css).toMatch(
      /\.badge \{[^}]*background-color: var\(--filters-badge-background\);[^}]*color: var\(--filters-badge-text\);/,
    );
    expect(css).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    const tokens = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokens).toContain(
      "--filters-button-border: var(--color-gray-frame);",
    );
    expect(tokens).toContain("--filters-button-text: var(--color-text);");
    expect(tokens).toMatch(
      /--filters-button-hover: color-mix\(\s*in srgb,\s*var\(--color-gray-frame\) 15%,\s*transparent\s*\);/,
    );
    expect(tokens).toContain("--filters-badge-background: var(--color-gold);");
    expect(tokens).toContain("--color-gold: #c9a44c;");
  });

  it("is not in the header any more", () => {
    const header = readFileSync("src/shared/BuyerHeader.tsx", "utf8");
    expect(header).not.toContain("HeaderFiltersButton");
    expect(header).not.toMatch(/import[^;]*Filters/);
    expect(header).not.toContain("<FiltersBar");
  });

  it("each page with filters renders it over its content", () => {
    for (const page of [
      "src/features/catalog/CatalogPage.tsx",
      "src/features/search/SearchPage.tsx",
      "src/features/feed/FeedPage.tsx",
    ]) {
      expect(readFileSync(page, "utf8")).toMatch(
        /<FiltersBar\s+panelId=\{PANEL_ID\}/,
      );
    }
  });
});
