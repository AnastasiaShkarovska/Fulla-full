import { afterEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import {
  FILTERS_BAR_ATTRIBUTE,
  FILTERS_BUTTON_ID,
  headerFilters,
  isOutsideFilters,
} from "./headerFilters";
import {
  FiltersBar,
  FiltersBarView,
  openFilterSection,
  sectionButtonId,
  type ActiveSections,
} from "./FiltersBar/FiltersBar";
import { activeSections, NO_FILTERS } from "../features/catalog/catalog";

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

const NONE: ActiveSections = {
  size: false,
  color: false,
  price: false,
  brand: false,
};

describe("the row of filter chips over a page (shared/FiltersBar)", () => {
  const view = (count: number, active = NONE, open = false) =>
    renderToString(
      <FiltersBarView
        panelId="catalog-filters"
        count={count}
        active={active}
        open={open}
        onToggle={() => {}}
        onSection={() => {}}
      />,
    );
  const chips = (markup: string) =>
    [...markup.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) =>
      (m[1] ?? "").replace(/<[^>]+>/g, ""),
    );

  it("«Фільтри», then «Розмір», «Колір», «Ціна», «Бренд», in one named row", () => {
    const markup = view(0);
    expect(chips(markup)).toEqual([
      "Фільтри",
      "Розмір",
      "Колір",
      "Ціна",
      "Бренд",
    ]);
    expect(markup).toMatch(
      /^<div data-filters-bar="" role="group" aria-label="Швидкі фільтри"/,
    );
  });

  it("«Фільтри · N» with the active filters, no number at 0", () => {
    expect(chips(view(3))[0]).toBe("Фільтри · 3");
    expect(view(3)).toContain('aria-label="Фільтри, активних фільтрів: 3"');
    expect(view(0)).toContain('aria-label="Фільтри"');
  });

  it("«Фільтри» is the panel's disclosure with the id the focus comes back to; always dark", () => {
    const markup = view(0);
    const first = /<button[^>]*>/.exec(markup)?.[0] ?? "";
    expect(first).toContain(`id="${FILTERS_BUTTON_ID}"`);
    expect(first).toContain('aria-expanded="false"');
    expect(first).toContain('aria-controls="catalog-filters"');
    expect(first).toContain("data-active");
    expect(/<button[^>]*>/.exec(view(0, NONE, true))?.[0]).toContain(
      'aria-expanded="true"',
    );
  });

  it("a quick chip is dark only while its section has a choice, and says so", () => {
    const markup = view(1, { ...NONE, color: true });
    const buttons = markup.match(/<button[^>]*>/g) ?? [];
    expect(buttons[1]).not.toContain("data-active");
    expect(buttons[2]).toContain("data-active");
    expect(buttons[2]).toContain('aria-label="Колір, вибрано"');
    expect(buttons[3]).not.toContain("aria-label");
  });

  it("«Фільтри» toggles the panel; a quick chip asks for its section", () => {
    const onToggle = vi.fn();
    const onSection = vi.fn();
    const tree = FiltersBarView({
      panelId: "p",
      count: 0,
      active: NONE,
      open: false,
      onToggle,
      onSection,
    });
    const buttons = elements(tree).filter((el) => el.type === "button");
    (buttons[0]?.props.onClick as () => void)();
    expect(onToggle).toHaveBeenCalledOnce();
    (buttons[3]?.props.onClick as () => void)();
    expect(onSection).toHaveBeenCalledWith("price");
  });

  it("is rendered by the page itself, with the panel closed at first", () => {
    const markup = renderToString(
      <FiltersBar panelId="search-filters" count={2} active={NONE} />,
    );
    expect(markup).toContain('aria-controls="search-filters"');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain("Фільтри · 2");
  });

  it("a quick chip opens the panel, expands its group and brings it into view", () => {
    headerFilters.register("catalog-filters");
    const frames: (() => void)[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: () => void) => {
      frames.push(cb);
      return frames.length;
    });
    const heading = {
      getAttribute: vi.fn(() => "false"),
      click: vi.fn(),
      scrollIntoView: vi.fn(),
      focus: vi.fn(),
    };
    let mounted = false;
    vi.stubGlobal("document", {
      getElementById: (id: string) =>
        mounted && id === sectionButtonId("catalog-filters", "size")
          ? heading
          : null,
    });
    openFilterSection("catalog-filters", "size");
    expect(headerFilters.get().open).toBe(true);
    // The panel is not in yet: the next frame tries again.
    frames.shift()?.();
    expect(frames).toHaveLength(1);
    mounted = true;
    frames.shift()?.();
    expect(heading.click).toHaveBeenCalledOnce();
    expect(heading.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    expect(heading.focus).toHaveBeenCalledWith({ preventScroll: true });
    vi.unstubAllGlobals();
  });

  it("the ids match the panel's groups (features/catalog/FilterPanel)", () => {
    expect(sectionButtonId("feed-filters", "brand")).toBe(
      "feed-filters-brand-button",
    );
    const panel = readFileSync("src/features/catalog/FilterPanel.tsx", "utf8");
    for (const section of ["size", "color", "price", "brand"]) {
      expect(panel).toContain(`id={\`\${id}-${section}\`}`);
    }
  });

  it("which chips are dark: the panel's own groups", () => {
    expect(activeSections(NO_FILTERS)).toEqual(NONE);
    expect(
      activeSections({
        ...NO_FILTERS,
        sizes: ["m"],
        colors: ["black"],
        minPrice: 500,
        brands: ["mint"],
      }),
    ).toEqual({ size: true, color: true, price: true, brand: true });
  });

  it("the look: one scrolling line of pills, dark «Фільтри», tokens only (themes too)", () => {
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
    expect(css).toMatch(
      /\.chip\.chip\[data-active\][^{]*\{[^}]*background-color: var\(--color-chip-active\);[^}]*color: var\(--color-on-chip-active\);/,
    );
    expect(css).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    const tokens = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokens).toContain("--color-chip-active: #1f2a1f;");
    expect(tokens).toContain("--color-on-chip-active: #ffffff;");
    const themes = readFileSync("src/shared/themes.css", "utf8");
    expect(themes.match(/--color-chip-active:/g)).toHaveLength(2);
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
