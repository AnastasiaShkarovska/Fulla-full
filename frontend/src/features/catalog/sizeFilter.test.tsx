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
import { extraSizeGroup, groupExtraSizes } from "../../shared/sizes";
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

  it("a size with nothing left is grey, struck and disabled — unless it is chosen (so it can be unticked)", () => {
    const render = (selected: string[]) =>
      renderToString(
        <SizeFilter
          id="f-size"
          options={[...options, { key: "L", label: "L", count: 0 }]}
          selected={selected}
          onToggle={() => {}}
          expanded
          onToggleExpanded={() => {}}
        />,
      ).match(/<button[^>]*aria-label="Розмір L[^"]*"[^>]*>/)?.[0] ?? "";
    expect(render([])).toContain('disabled=""');
    expect(render([])).toContain('data-out=""');
    expect(render(["L"])).not.toContain("disabled");
    expect(render(["L"])).toContain('data-out=""');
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

  it("stays collapsed with the chosen sizes on its heading row («Розмір · 2»), the gold border, no «Скоро»", () => {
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
    expect(markup).toMatch(
      /Розмір<span[^>]*> · 2<\/span><\/span><span[^>]*><span[^>]*>M, One size<\/span>/,
    );
    expect(markup).toMatch(
      /<section[^>]*data-active=""[^>]*><h3[^>]*><button id="f-size-button"[^>]*aria-expanded="false"/,
    );
    expect(markup).not.toContain("Скоро");
    // Collapsed: the sizes themselves are not rendered until the heading is pressed.
    expect(markup).not.toContain('aria-label="Розмір M, 5 товарів"');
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
    // Two named, the other two as «+2»; the heading counts all four.
    expect(markup).toMatch(
      /Розмір<span[^>]*> · 4<\/span><\/span><span[^>]*><span[^>]*>[^<]+, [^<]+ \+2<\/span>/,
    );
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

  it("section cards: white, a light border, gold when something is chosen; the chevron turns", () => {
    expect(rule(".group")).toContain(
      "border: var(--border-width) solid var(--filters-card-border)",
    );
    expect(rule(".group")).toContain(
      "border-radius: var(--filters-card-radius)",
    );
    expect(rule(".group[data-active]")).toContain(
      "border-color: var(--filters-card-border-active)",
    );
    expect(rule(".group[data-open] .groupChevron")).toContain(
      "transform: rotate(180deg)",
    );
    expect(rule(".groupIcon")).toContain("color: var(--filters-icon)");
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{[^}]*\.groupChevron[^}]*transition: none/,
    );
  });

  it("size chips: 40px, radius 8; chosen cream + gold + dark gold; out of stock grey and struck", () => {
    expect(rule(".size,\n.size:hover:not(:disabled)")).toContain(
      "min-width: var(--filters-chip-size)",
    );
    expect(rule(".size,\n.size:hover:not(:disabled)")).toContain(
      "border-radius: var(--filters-chip-radius)",
    );
    const chosen = rule(
      '.size[aria-pressed="true"],\n.size[aria-pressed="true"]:hover:not(:disabled)',
    );
    expect(chosen).toContain(
      "background-color: var(--filters-selected-background)",
    );
    expect(chosen).toContain("border-color: var(--filters-card-border-active)");
    expect(chosen).toContain("color: var(--filters-selected-text)");
    expect(rule(".size[data-out],\n.size:disabled")).toContain(
      "text-decoration: line-through",
    );
  });
});

describe("groupExtraSizes: «Інші розміри» in groups", () => {
  const keys = (labels: readonly string[]) =>
    labels.map((label) => ({ key: sizeKey(label) }));
  const grouped = (labels: readonly string[]) =>
    groupExtraSizes(keys(labels)).map(({ group, options }) => [
      group,
      options.map((option) => option.key),
    ]);

  it.each([
    ["extended", ["XXXS", "XXS", "3XL", "4XL", "5XL", "6XL", "xxxl", "3xs"]],
    [
      "intermediate",
      [
        "XXXS-XXS",
        "XS-S",
        "XS/S",
        "S-M",
        "S/M",
        "M-L",
        "M/L",
        "L-XL",
        "L/XL",
        "XL-XXL",
        "XL/XXL",
        "XL-3XL",
        "XXL/3XL",
        "3XL/4XL",
      ],
    ],
    [
      "eu",
      [
        "32",
        "34",
        "36",
        "38",
        "40",
        "42",
        "44",
        "46",
        "48",
        "50",
        "52",
        "54",
        "56",
      ],
    ],
    ["jeans", ["23", "25", "26", "27", "29", "30", "31", "33"]],
    [
      "kids",
      [
        "80",
        "86",
        "92",
        "98",
        "104",
        "80-86",
        "92-98",
        "104-110",
        "116-122",
        "128-134",
      ],
    ],
    ["universal", ["One size", "ONE SIZE PLUS", "UN", "БР"]],
    ["other", ["57", "35", "XXL-M2", "Petite", "36.5", "200"]],
  ])("%s: every example lands in it", (group, labels) => {
    for (const label of labels) {
      expect(extraSizeGroup(sizeKey(label)), label).toBe(group);
    }
  });

  it("keeps the groups in order and leaves empty ones out", () => {
    expect(
      grouped(["One size", "42", "XS/S", "Petite", "3XL", "98", "27"]).map(
        ([group]) => group,
      ),
    ).toEqual([
      "extended",
      "intermediate",
      "eu",
      "jeans",
      "kids",
      "universal",
      "other",
    ]);
    expect(grouped(["42", "One size"]).map(([group]) => group)).toEqual([
      "eu",
      "universal",
    ]);
    expect(groupExtraSizes([])).toEqual([]);
  });

  it("sorts inside each group", () => {
    expect(grouped(["6XL", "XXS", "3XL", "XXXS", "5XL", "4XL"])).toEqual([
      ["extended", ["XXXS", "XXS", "3XL", "4XL", "5XL", "6XL"]],
    ]);
    // By the first size; the «-» and «/» spellings of one pair side by side.
    expect(
      grouped([
        "XL/XXL",
        "S/M",
        "XS-S",
        "3XL/4XL",
        "S-M",
        "XL-3XL",
        "XS/S",
        "XL-XXL",
        "XXXS-XXS",
      ]),
    ).toEqual([
      [
        "intermediate",
        [
          "XXXS-XXS",
          "XS-S",
          "XS/S",
          "S-M",
          "S/M",
          "XL-XXL",
          "XL/XXL",
          "XL-3XL",
          "3XL/4XL",
        ],
      ],
    ]);
    expect(grouped(["56", "34", "40"])).toEqual([["eu", ["34", "40", "56"]]]);
    expect(grouped(["29", "25", "33"])).toEqual([
      ["jeans", ["25", "29", "33"]],
    ]);
    // By the first number: a height, then the range that starts with it.
    expect(grouped(["104-110", "92", "80-86", "104", "80", "86"])).toEqual([
      ["kids", ["80", "80-86", "86", "92", "104", "104-110"]],
    ]);
    // «One size» first.
    expect(grouped(["ONE SIZE PLUS", "One size"])).toEqual([
      ["universal", ["One size", "ONE SIZE PLUS"]],
    ]);
  });

  it("a number that could be EU or jeans goes by the ranges: even 32–56 is EU, 23–33 a waist", () => {
    expect(extraSizeGroup("32")).toBe("eu");
    expect(extraSizeGroup("33")).toBe("jeans");
    expect(extraSizeGroup("30")).toBe("jeans");
    expect(extraSizeGroup("34")).toBe("eu");
  });

  it("an unknown size goes to «Інше»", () => {
    expect(grouped(["Petite", "XXL-M2"])).toEqual([
      ["other", ["PETITE", "XXL-M2"]],
    ]);
  });

  it.each([
    "One size",
    "ONE SIZE",
    "one-size",
    "UN",
    "Universal",
    "БР",
    "бр",
    "Безрозмірний",
  ])("%j is the one «One size» circle", (label) => {
    expect(sizeKey(label)).toBe("One size");
  });

  it("synonyms of One size merge into one circle that filters every spelling; ONE SIZE PLUS stays apart", () => {
    const items = [
      card("one", [size("One size")]),
      card("caps", [size("ONE SIZE")]),
      card("un", [size("UN")]),
      card("universal", [size("Universal")]),
      card("br", [size("БР")]),
      card("bez", [size("безрозмірний")]),
      card("plus", [size("ONE SIZE PLUS")]),
      card("m", [size("M")]),
    ];
    const options = sizeOptions(items);
    expect(options.filter((o) => o.key === "One size")).toEqual([
      { key: "One size", label: "One size", count: 6 },
    ]);
    expect(options.some((o) => o.key === "ONE SIZE PLUS")).toBe(true);
    expect(
      filterCatalog(items, { ...NO_FILTERS, sizes: ["One size"] }).map(
        (i) => i.id,
      ),
    ).toEqual(["one", "caps", "un", "universal", "br", "bez"]);
  });

  it("the open «Інші розміри» shows each group under its small title", () => {
    const opt = (key: string) => ({ key, label: key, count: 2 });
    const markup = renderToString(
      <SizeFilter
        id="f-size"
        options={[
          opt("M"),
          opt("3XL"),
          opt("S/M"),
          opt("42"),
          opt("One size"),
          opt("Petite"),
        ]}
        selected={[]}
        onToggle={() => {}}
        expanded
        onToggleExpanded={() => {}}
      />,
    );
    const titles = [
      ...markup.matchAll(/<p id="f-size-more-([a-z]+)"[^>]*>([^<]*)<\/p>/g),
    ].map((match) => [match[1], match[2]]);
    expect(titles).toEqual([
      ["extended", "Розширені"],
      ["intermediate", "Проміжні"],
      ["eu", "Європейські (EU)"],
      ["universal", "Універсальні"],
      ["other", "Інше"],
    ]);
    // Each list is named by its title; the sizes stay the smaller circles.
    expect(markup).toMatch(
      /<ul[^>]*aria-labelledby="f-size-more-eu"[^>]*><li><button[^>]*class="[^"]*_sizeSmall[^"]*"[^>]*>42<\/button>/,
    );
    expect(markup).not.toContain("Джинси");
    expect(markup).toMatch(/aria-expanded="true"[^>]*>Згорнути/);
  });
});
