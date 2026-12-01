import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { withFilterParams } from "../../shared/filterLinks";
import {
  countActiveFilters,
  filterCatalog,
  filterChips,
  filtersKey,
  isSingleBrandView,
  NO_FILTERS,
  parseFilters,
  sizeKey,
  sizeOptions,
  withoutFilter,
  withoutFilters,
  withSelectedSizes,
  withSizeToggled,
} from "./catalog";
import { FilterPanel } from "./FilterPanel";
import { withFilters } from "./filterState";
import { SizeFilter } from "./SizeFilter";

type AnyProps = Record<string, unknown> & { children?: ReactNode };
function elements(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<AnyProps>(node)) return [];
  return [node, ...elements(node.props.children)];
}

const size = (label: string, available = true) => ({ label, available });
const card = (
  id: string,
  sizes?: { label: string; available: boolean }[],
  brandName = "Mint",
  priceUah = 1000,
) => ({ id, brandName, priceUah, sizes });

describe("sizeKey", () => {
  it("trims, upper-cases letter sizes and unifies 2XL = XXL", () => {
    expect(sizeKey(" m ")).toBe("M");
    expect(sizeKey("xl")).toBe("XL");
    expect(sizeKey("2xl")).toBe("XXL");
    expect(sizeKey("XXXL")).toBe("3XL");
    expect(sizeKey("42")).toBe("42");
  });

  it("keeps a composite as one size, without spaces around «/»", () => {
    expect(sizeKey(" xs / s ")).toBe("XS/S");
    expect(sizeKey("S/M")).toBe("S/M");
  });

  it.each([
    "one size",
    "Onesize",
    "ONE-SIZE",
    "universal",
    "Універсальний",
    "єдиний",
  ])("%j → «One size»", (label) => {
    expect(sizeKey(label)).toBe("One size");
  });
});

describe("sizeOptions", () => {
  const items = [
    card("a", [size("m"), size("XS"), size("42"), size("one size")]),
    card("b", [size("M"), size("2XL"), size("XS/S"), size("26")]),
    card("c", [
      size("S/M"),
      size("xxl"),
      size("3XL"),
      size("44"),
      size("L", false),
    ]),
    card("d"), // a brand card: no sizes
  ];

  it("takes only sizes in stock and counts the products that have each", () => {
    const options = sizeOptions(items);
    expect(options.find((o) => o.key === "M")?.count).toBe(2);
    expect(options.find((o) => o.key === "XXL")?.count).toBe(2);
    expect(options.some((o) => o.key === "L")).toBe(false);
  });

  it("orders letters, then composites, then numbers, «One size» last", () => {
    expect(sizeOptions(items).map((o) => o.key)).toEqual([
      "XS",
      "M",
      "XXL",
      "3XL",
      "XS/S",
      "S/M",
      "26",
      "42",
      "44",
      "One size",
    ]);
  });

  it("keeps a chosen size with nothing left at 0, so it can be unticked", () => {
    const options = withSelectedSizes(sizeOptions(items), ["L"]);
    expect(options.find((o) => o.key === "L")).toEqual({
      key: "L",
      label: "L",
      count: 0,
    });
  });
});

describe("filtering by size", () => {
  const items = [
    card("m", [size("M")]),
    card("xs", [size("xs")]),
    card("m-out", [size("M", false)]),
    card("brand-card"),
    card("gunia-m", [size("M")], "Gunia", 3000),
  ];
  const ids = (list: readonly { id: string }[]) => list.map((item) => item.id);

  it("keeps cards with any chosen size in stock (OR); cards without sizes never pass", () => {
    expect(ids(filterCatalog(items, { ...NO_FILTERS, sizes: ["M"] }))).toEqual([
      "m",
      "gunia-m",
    ]);
    expect(
      ids(filterCatalog(items, { ...NO_FILTERS, sizes: ["M", "XS"] })),
    ).toEqual(["m", "xs", "gunia-m"]);
  });

  it("combines with the brand and the price (AND)", () => {
    expect(
      ids(
        filterCatalog(items, {
          ...NO_FILTERS,
          sizes: ["M"],
          brands: ["gunia"],
        }),
      ),
    ).toEqual(["gunia-m"]);
    expect(
      ids(
        filterCatalog(items, { ...NO_FILTERS, sizes: ["M"], maxPrice: 2000 }),
      ),
    ).toEqual(["m"]);
  });
});

describe("?size= in the URL", () => {
  it("ignores sizes that no card of the catalogue has", () => {
    const params = new URLSearchParams("size=M&size=ZZZ&size=xs");
    expect(parseFilters(params, null, new Set(["M", "XS"])).sizes).toEqual([
      "M",
      "XS",
    ]);
    // while the catalogue is loading, every size is kept
    expect(parseFilters(params).sizes).toEqual(["M", "ZZZ", "XS"]);
  });

  it("a click adds the size, a second click removes it", () => {
    let params = withSizeToggled(new URLSearchParams("brand=mint"), "m");
    expect(params.toString()).toBe("brand=mint&size=M");
    params = withSizeToggled(params, "XS/S");
    expect(params.getAll("size")).toEqual(["M", "XS/S"]);
    expect(withSizeToggled(params, "M").getAll("size")).toEqual(["XS/S"]);
  });

  it("is read back normalized, once each, and survives a reload", () => {
    const filters = parseFilters(
      new URLSearchParams("size=m&size=M&size=one%20size"),
    );
    expect(filters.sizes).toEqual(["M", "One size"]);
    const href = withFilters("/", filters);
    expect(parseFilters(new URL(href, "http://x").searchParams).sizes).toEqual([
      "M",
      "One size",
    ]);
  });

  it("travels between / and /feed with the other filters", () => {
    expect(withFilterParams("/feed", "?size=M&maxPrice=2000&utm=x")).toBe(
      "/feed?size=M&maxPrice=2000",
    );
  });

  it("counts on «Фільтри», gets a chip, and «Скинути все» removes it", () => {
    const filters = { ...NO_FILTERS, sizes: ["M", "XS/S"] };
    expect(countActiveFilters(filters)).toBe(2);
    expect(filtersKey(filters)).not.toBe(filtersKey(NO_FILTERS));
    const chips = filterChips(filters, []);
    expect(
      chips.map((chip) => [chip.id, chip.label, chip.removeLabel]),
    ).toEqual([
      ["size:M", "Розмір M", "Скинути фільтр: розмір M"],
      ["size:XS/S", "Розмір XS/S", "Скинути фільтр: розмір XS/S"],
    ]);
    const params = new URLSearchParams("size=M&size=XS%2FS&brand=mint");
    expect(withoutFilter(params, "size:M").getAll("size")).toEqual(["XS/S"]);
    expect(withoutFilters(params).toString()).toBe("");
  });

  it("a brand page with a size is the ordinary catalogue", () => {
    expect(
      isSingleBrandView({ ...NO_FILTERS, brands: ["mint"], sizes: ["M"] }),
    ).toBe(false);
  });
});

describe("the «Розмір» group", () => {
  const options = [
    { key: "M", label: "M", count: 5 },
    { key: "One size", label: "One size", count: 1 },
  ];

  it("renders a toggle per size with aria-pressed and «Розмір M, 5 товарів»", () => {
    const markup = renderToString(
      <SizeFilter
        id="f-size"
        options={options}
        selected={["M"]}
        onToggle={() => {}}
        expanded
        onToggleExpanded={() => {}}
      />,
    );
    const button = (label: string) =>
      markup.match(
        new RegExp(`<button[^>]*aria-label="Розмір ${label}[^"]*"[^>]*>`),
      )?.[0] ?? "";
    expect(button("M")).toContain('aria-pressed="true"');
    expect(button("M")).toContain('aria-label="Розмір M, 5 товарів"');
    expect(button("One size")).toContain('aria-pressed="false"');
    expect(markup).toContain(">One size</button>");
  });

  it("a click toggles that size, inside a fieldset named «Розмір»", () => {
    const onToggle = vi.fn();
    const tree = SizeFilter({
      id: "f-size",
      options,
      selected: [],
      onToggle,
      expanded: true,
      onToggleExpanded: () => {},
    });
    const all = elements(tree);
    expect(all[0]?.type).toBe("fieldset");
    expect(all.find((e) => e.type === "legend")?.props.children).toBe("Розмір");
    const buttons = all.filter((e) => e.type === "button");
    (buttons[1]?.props.onClick as () => void)();
    expect(onToggle).toHaveBeenCalledWith("One size");
  });

  it("is open with «Розмір · 2» when sizes are chosen, and no longer «Скоро»", () => {
    const markup = renderToString(
      <FilterPanel
        applied={{ chips: [], onRemove: () => undefined }}
        id="f"
        isDrawer={false}
        onClose={() => {}}
        appliedPrice={{ min: null, max: null }}
        onApplyPrice={() => {}}
        onResetPrice={() => {}}
        brandOptions={[]}
        selectedBrands={[]}
        onToggleBrand={() => {}}
        sizeOptions={options}
        selectedSizes={["M", "One size"]}
        onToggleSize={() => {}}
        onResetAll={() => {}}
        resultCount={3}
        announcement={null}
      />,
    );
    expect(markup).toMatch(/Розмір<span[^>]*>· 2<\/span>/);
    expect(markup).toMatch(/id="f-size-button"[^>]*aria-expanded="true"/);
    expect(markup).toContain('aria-label="Розмір M, 5 товарів"');
  });
});

describe("«Розмір»: XS…XXL always, the rest under «Інші розміри»", () => {
  const opt = (key: string, count = 3) => ({ key, label: key, count });
  // In size order, as sizeOptions gives them.
  const options = [
    opt("XXS"),
    opt("XS"),
    opt("S"),
    opt("M"),
    opt("L"),
    opt("XL"),
    opt("XXL"),
    opt("3XL"),
    opt("XS/S"),
    opt("S/M", 438),
    opt("One size"),
  ];
  const render = (
    selected: string[] = [],
    expanded = false,
    list: typeof options = options,
  ) =>
    renderToString(
      <SizeFilter
        id="f-size"
        options={list}
        selected={selected}
        onToggle={() => {}}
        expanded={expanded}
        onToggleExpanded={() => {}}
      />,
    );
  const labels = (markup: string) =>
    [
      ...markup.matchAll(/<button[^>]*aria-pressed[^>]*>([^<]*)<\/button>/g),
    ].map((match) => match[1]);

  it("shows XS, S, M, L, XL, XXL in that order, always", () => {
    expect(labels(render())).toEqual(["XS", "S", "M", "L", "XL", "XXL"]);
    expect(labels(render([], true)).slice(0, 6)).toEqual([
      "XS",
      "S",
      "M",
      "L",
      "XL",
      "XXL",
    ]);
  });

  it("hides the other sizes behind «Інші розміри (5) ▾» until the click", () => {
    const closed = render();
    expect(closed).not.toContain(">S/M</button>");
    expect(closed).not.toContain('id="f-size-more"');
    expect(closed).toMatch(
      /<button[^>]*aria-expanded="false"[^>]*aria-controls="f-size-more"[^>]*>Інші розміри \(5\)/,
    );

    const open = render([], true);
    expect(labels(open).slice(6)).toEqual([
      "XXS",
      "3XL",
      "XS/S",
      "S/M",
      "One size",
    ]);
    expect(open).toMatch(/aria-expanded="true"[^>]*>Згорнути/);
    // The same tooltip and name as before.
    expect(open).toContain('title="Розмір S/M, 438 товарів"');
    // One step smaller than the base sizes.
    expect(open).toMatch(/class="[^"]*_sizeSmall[^"]*"[^>]*>S\/M</);
    expect(open).not.toMatch(/class="[^"]*_sizeSmall[^"]*"[^>]*>M</);
  });

  it("the button toggles through the panel's state", () => {
    const onToggleExpanded = vi.fn();
    const tree = SizeFilter({
      id: "f-size",
      options,
      selected: [],
      onToggle: () => {},
      expanded: false,
      onToggleExpanded,
    });
    const more = elements(tree).find(
      (e) => e.type === "button" && e.props["aria-controls"] === "f-size-more",
    );
    (more?.props.onClick as () => void)();
    expect(onToggleExpanded).toHaveBeenCalledOnce();
  });

  it("a chosen other size keeps the block open, so it never disappears", () => {
    const markup = render(["S/M"], false);
    expect(markup).toContain('id="f-size-more"');
    expect(markup).toMatch(/aria-pressed="true"[^>]*>S\/M<\/button>/);
    // Nothing to collapse while a size there is chosen.
    expect(markup).not.toContain("Згорнути");
    expect(markup).not.toContain("Інші розміри (");
  });

  it("without other sizes there is no button", () => {
    const markup = render([], false, options.slice(1, 7));
    expect(labels(markup)).toEqual(["XS", "S", "M", "L", "XL", "XXL"]);
    expect(markup).not.toContain("Інші розміри");
    expect(markup).not.toContain("aria-expanded");
  });

  it("only other sizes: the button alone, the base list is not rendered empty", () => {
    const markup = render([], false, [opt("42"), opt("44")]);
    expect(markup).not.toContain('id="f-size-list"');
    expect(markup).toContain("Інші розміри (2)");
  });

  it("the panel counts every chosen size, the other ones too", () => {
    const markup = renderToString(
      <FilterPanel
        applied={{ chips: [], onRemove: () => undefined }}
        id="f"
        isDrawer={false}
        onClose={() => {}}
        appliedPrice={{ min: null, max: null }}
        onApplyPrice={() => {}}
        onResetPrice={() => {}}
        brandOptions={[]}
        selectedBrands={[]}
        onToggleBrand={() => {}}
        sizeOptions={options}
        selectedSizes={["M", "XL", "S/M", "One size"]}
        onToggleSize={() => {}}
        onResetAll={() => {}}
        resultCount={3}
        announcement={null}
      />,
    );
    expect(markup).toMatch(/Розмір<span[^>]*>· 4<\/span>/);
    expect(markup).toContain('id="f-size-more"');
  });
});

describe("filter panel look (CatalogPage.module.css)", () => {
  // Vitest does not load CSS: the rules are read as text, from the file the app uses.
  const css = readFileSync(
    "src/features/catalog/CatalogPage.module.css",
    "utf8",
  );
  const rule = (selector: string) => {
    const start = css.indexOf(`${selector} {`);
    return start < 0 ? "" : css.slice(start, css.indexOf("}", start));
  };

  it("«Фільтри» is no longer a page button: its look is the header's", () => {
    expect(rule(".filtersButton")).toBe("");
    expect(css).not.toContain(".filtersBadge");
  });

  it("group titles and «+/−» turn green on hover", () => {
    expect(rule(".groupToggle:hover:not(:disabled)")).toContain(
      "color: var(--color-green)",
    );
    expect(rule(".groupToggle:hover:not(:disabled) .groupIcon")).toContain(
      "color: var(--color-green)",
    );
  });
});
