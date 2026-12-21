import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import type { FeedCard } from "../../api/types";
import { BrandFilterView } from "./BrandFilter";
import { CatalogResults } from "./CatalogPage";
import { FilterGroupView } from "./FilterGroup";
import { AppliedFilters } from "./AppliedFilters";
import { FilterPanel, FilterPanelFooter } from "./FilterPanel";
import { PriceFilterView } from "./PriceFilter";
import {
  brandOptions,
  filterChips,
  initialPriceDraft,
  NO_FILTERS,
  NO_PRICE_RANGE,
  type BrandOption,
  type CatalogFilters,
  type SizeOption,
  type PriceDraft,
  type PriceRange,
  type FilterChip,
} from "./catalog";

type AnyProps = Record<string, unknown> & { children?: ReactNode };

/** Hook-free components whose output the tests look into (called as plain functions). */
const HOOK_FREE = new Set<unknown>([AppliedFilters]);

/** All elements of a tree returned by a hook-free component, depth first. */
function elements(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<AnyProps>(node)) return [];
  if (HOOK_FREE.has(node.type)) {
    const render = node.type as (props: AnyProps) => ReactNode;
    return [node, ...elements(render(node.props))];
  }
  return [node, ...elements(node.props.children)];
}

/** Text of an element's children (strings and numbers only). */
function text(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(text).join("");
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (isValidElement<AnyProps>(node)) return text(node.props.children);
  return "";
}

function buttonByText(tree: ReactNode, label: string) {
  const found = elements(tree).find(
    (element) => element.type === "button" && text(element) === label,
  );
  if (!found) throw new Error(`no button «${label}»`);
  return found;
}

function byId(tree: ReactNode, id: string) {
  const found = elements(tree).find((element) => element.props.id === id);
  if (!found) throw new Error(`no element #${id}`);
  return found;
}

const BRANDS: BrandOption[] = brandOptions([
  { brandName: "Gunia" },
  { brandName: "Barricade" },
  { brandName: "Barricade" },
]);

/** Collapsed brand list without a search query. */
const LIST_STATE = {
  expanded: false,
  onToggleExpanded: () => {},
  query: "",
  onQuery: () => {},
};

function panel(
  appliedPrice: PriceRange,
  extra: {
    brands?: readonly BrandOption[] | null;
    selected?: string[];
    sizes?: readonly SizeOption[] | null;
    selectedSizes?: string[];
    chips?: readonly FilterChip[];
    isDrawer?: boolean;
    resultsPending?: boolean;
  } = {},
) {
  return renderToString(
    <FilterPanel
      id="f"
      isDrawer={extra.isDrawer ?? false}
      onClose={() => {}}
      appliedPrice={appliedPrice}
      onApplyPrice={() => {}}
      onResetPrice={() => {}}
      brandOptions={extra.brands === undefined ? BRANDS : extra.brands}
      selectedBrands={extra.selected ?? []}
      onToggleBrand={() => {}}
      sizeOptions={extra.sizes === undefined ? [] : extra.sizes}
      selectedSizes={extra.selectedSizes ?? []}
      onToggleSize={() => {}}
      onResetAll={() => {}}
      resultCount={12}
      resultsPending={extra.resultsPending}
      announcement={null}
      applied={{ chips: extra.chips ?? [], onRemove: () => {} }}
    />,
  );
}

function priceView(draft: PriceDraft, applied: PriceRange = NO_PRICE_RANGE) {
  const onApply = vi.fn();
  const onReset = vi.fn();
  const onDraft = vi.fn();
  const props = { id: "p", applied, onApply, onReset, draft, onDraft };
  return {
    tree: PriceFilterView(props),
    markup: renderToString(<PriceFilterView {...props} />),
    onApply,
    onReset,
    onDraft,
  };
}

const card = (id: string, priceUah: number): FeedCard =>
  ({
    id,
    name: `Товар ${id}`,
    brandName: "Бренд",
    priceUah,
    photoUrl: "https://img.example/x.jpg",
    productUrl: "https://brand.example/x",
  }) as FeedCard;

function results(items: FeedCard[], filters: CatalogFilters) {
  const onResetAll = vi.fn();
  const props = {
    status: "success" as const,
    items,
    chips: filterChips(filters, BRANDS),
    favoriteIds: new Set<string>(),
    onRetry: vi.fn(),
    onResetAll,
  };
  return { tree: CatalogResults(props), props, onResetAll };
}

/** «Застосовані фільтри» of the panel for these filters (the chips are never on the screen). */
function applied(filters: CatalogFilters) {
  const onRemoveChip = vi.fn();
  const tree = (
    <AppliedFilters
      id="f"
      chips={filterChips(filters, BRANDS)}
      onRemove={onRemoveChip}
    />
  );
  return { tree, markup: renderToString(tree), onRemoveChip };
}

const price = (min: number | null, max: number | null): CatalogFilters => ({
  ...NO_FILTERS,
  minPrice: min,
  maxPrice: max,
});

describe("filter panel groups", () => {
  it("has «Розмір», «Ціна», «Бренд»; no «Категорія одягу» (it is the header's «Одяг») and no «Колір»", () => {
    const markup = panel(NO_PRICE_RANGE);
    for (const group of ["Розмір", "Ціна", "Бренд"]) {
      expect(markup).toContain(group);
    }
    expect(markup).not.toContain("Категорія одягу");
    expect(markup).not.toContain("Колір");
  });

  it("nothing chosen: every group is collapsed; each card says «Будь-який» / «Будь-яка» / «Усі»", () => {
    const markup = panel(NO_PRICE_RANGE);
    expect(markup).toMatch(/id="f-size-button"[^>]*aria-expanded="false"/);
    expect(markup).toMatch(/id="f-price-button"[^>]*aria-expanded="false"/);
    expect(markup).toMatch(/id="f-brand-button"[^>]*aria-expanded="false"/);
    expect(markup).not.toContain("Скоро");
    expect(markup).not.toContain('role="slider"');
    // The summaries, grey (data-empty), and no card has the gold border (data-active).
    for (const empty of ["Будь-який", "Будь-яка", "Усі"]) {
      expect(markup).toMatch(
        new RegExp(`data-empty=""><span[^>]*>${empty}</span>`),
      );
    }
    expect(markup).not.toContain("data-active");
  });

  it("a price filter applied: «Ціна» stays collapsed, its heading says «Ціна · 1» and the range", () => {
    const markup = panel({ min: 500, max: 2500 });
    expect(markup).toMatch(
      /id="f-price-button"[^>]*aria-expanded="false"[^>]*aria-controls="f-price-body"/,
    );
    expect(markup).not.toContain('id="f-price-body"');
    expect(markup).not.toContain('role="slider"');
    // The count and the summary on the card's heading row, and its gold border.
    expect(markup).toMatch(/Ціна<span[^>]*> · 1<\/span>/);
    expect(plain(markup)).toContain(">500–2 500 грн<");
    expect(markup).toMatch(
      /<section[^>]*data-active=""[^>]*><h3[^>]*><button id="f-price-button"/,
    );
    expect(markup).toMatch(/id="f-size-button"[^>]*aria-expanded="false"/);
  });

  it("every filter chosen: still every group collapsed, each heading with its count", () => {
    const markup = panel(
      { min: 500, max: 2500 },
      {
        selected: ["gunia", "barricade"],
        sizes: [{ key: "M", label: "M", count: 3 }],
        selectedSizes: ["M"],
      },
    );
    const expanded = [...markup.matchAll(/aria-expanded="(true|false)"/g)];
    expect(expanded.length).toBeGreaterThanOrEqual(3);
    expect(expanded.every(([, value]) => value === "false")).toBe(true);
    expect(markup).toMatch(/Розмір<span[^>]*> · 1<\/span>/);
    expect(markup).toMatch(/Ціна<span[^>]*> · 1<\/span>/);
    expect(markup).toMatch(/Бренд<span[^>]*> · 2<\/span>/);
    expect(markup).not.toContain('role="region"');
  });
});

describe("a collapsible group", () => {
  function group(open: boolean) {
    const onToggle = vi.fn();
    const props = {
      id: "g",
      title: "Ціна",
      icon: <svg data-icon="" />,
      summary: open ? "800–3 500 грн" : null,
      empty: "Будь-яка",
      open,
      onToggle,
      reduceMotion: true,
      children: <p>вміст</p>,
    };
    return {
      tree: FilterGroupView(props),
      markup: renderToString(<FilterGroupView {...props} />),
      onToggle,
    };
  }

  it("collapsed: icon, title, grey «Будь-яка», a chevron; aria-expanded=false, no content; a click toggles", () => {
    const { tree, markup, onToggle } = group(false);
    expect(markup).toMatch(
      /<button id="g-button" type="button"[^>]*aria-expanded="false" aria-controls="g-body"/,
    );
    expect(markup).toMatch(/aria-hidden="true"><svg data-icon=""/);
    expect(markup).toMatch(/data-empty=""><span[^>]*>Будь-яка<\/span>/);
    expect(markup).not.toContain("data-active");
    expect(markup).not.toContain("data-open");
    expect(markup).not.toContain("вміст");
    (byId(tree, "g-button").props.onClick as () => void)();
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("a count: «Ціна · 2» in the title, also while collapsed; none for 0", () => {
    const props = {
      id: "g",
      title: "Ціна",
      icon: null,
      summary: "800–3 500 грн",
      empty: "Будь-яка",
      open: false,
      onToggle: () => undefined,
      reduceMotion: true,
      children: <p>вміст</p>,
    };
    const counted = renderToString(<FilterGroupView {...props} count={2} />);
    expect(counted).toMatch(/aria-expanded="false"/);
    expect(counted).toMatch(/>Ціна<span[^>]*> · 2<\/span><\/span>/);
    const none = renderToString(<FilterGroupView {...props} count={0} />);
    expect(none).not.toContain(" · ");
  });

  it("expanded with a choice: the summary, the gold border, the turned chevron and the content in a region named by the heading", () => {
    const { markup } = group(true);
    expect(markup).toContain('aria-expanded="true"');
    expect(markup).toMatch(/<section[^>]*data-active=""[^>]*data-open=""/);
    expect(markup).toContain(">800–3 500 грн<");
    expect(markup).not.toContain("data-empty");
    expect(markup).toMatch(
      /id="g-body" role="region" aria-labelledby="g-button"/,
    );
    expect(markup).toContain("вміст");
  });
});

/** «2 500» in the fields and the button uses a no-break space. */
const plain = (text: string) => text.replace(/\u00a0/g, " ");

/** The «Показати …» button under the slider. */
function applyButton(tree: ReactNode) {
  const found = elements(tree).find(
    (element) =>
      element.type === "button" && text(element).startsWith("Показати"),
  );
  if (!found) throw new Error("no «Показати …» button");
  return found;
}

describe("price group: fields, slider, «Показати …»", () => {
  const start = initialPriceDraft(NO_PRICE_RANGE);

  it("[Від … грн] – [До … грн]: visible labels, numeric fields, «грн» inside, no «Ок»", () => {
    const { markup } = priceView(start);
    expect(markup).toMatch(/<label for="p-min"[^>]*>Від<\/label>/);
    expect(markup).toMatch(/<label for="p-max"[^>]*>До<\/label>/);
    expect(markup.match(/inputMode="numeric"/g)).toHaveLength(2);
    expect(markup.match(/aria-hidden="true">грн<\/span>/g)).toHaveLength(2);
    expect(markup).toContain('value="10\u00a0000"');
    expect(markup).not.toMatch(/>Ок</);
  });

  it("the button names the range and follows the draft: 4 variants", () => {
    const label = (min: number | null, max: number | null) =>
      plain(text(applyButton(priceView(initialPriceDraft({ min, max })).tree)));
    expect(label(500, 2500)).toBe("Показати від 500 до 2 500 грн");
    expect(label(null, 2500)).toBe("Показати до 2 500 грн");
    expect(label(500, null)).toBe("Показати від 500 грн");
    expect(label(null, null)).toBe("Показати всі ціни");
  });

  it("a click applies the range of the fields (one still being typed in too)", () => {
    const draft = { ...initialPriceDraft(NO_PRICE_RANGE), minText: "500" };
    const { tree, onApply } = priceView({ ...draft, maxText: "2500" });
    const button = applyButton(tree);
    expect(button.props.disabled).toBe(false);
    expect(plain(text(button))).toBe("Показати від 500 до 2 500 грн");
    (button.props.onClick as () => void)();
    expect(onApply).toHaveBeenCalledWith({ min: 500, max: 2500 });
  });

  it("Enter in a field commits it and applies", () => {
    const draft = { ...initialPriceDraft(NO_PRICE_RANGE), maxText: "2500" };
    const { tree, onDraft, onApply } = priceView(draft);
    const preventDefault = vi.fn();
    (byId(tree, "p-max").props.onKeyDown as (e: unknown) => void)({
      key: "Enter",
      preventDefault,
    });
    expect(preventDefault).toHaveBeenCalled();
    expect(onDraft).toHaveBeenLastCalledWith({ type: "commit", thumb: "max" });
    expect(onApply).toHaveBeenCalledWith({ min: null, max: 2500 });
  });

  it("disabled while the range equals the applied one; Enter then applies nothing", () => {
    const applied = { min: 500, max: 2500 };
    const same = priceView(initialPriceDraft(applied), applied);
    expect(applyButton(same.tree).props.disabled).toBe(true);
    expect(same.markup).toMatch(
      /<button type="button"[^>]*disabled=""[^>]*>Показати/,
    );
    (byId(same.tree, "p-min").props.onKeyDown as (e: unknown) => void)({
      key: "Enter",
      preventDefault: vi.fn(),
    });
    expect(same.onApply).not.toHaveBeenCalled();

    // No filter and the thumbs on the edges: nothing to apply either.
    expect(applyButton(priceView(start).tree).props.disabled).toBe(true);
  });

  it("two accessible thumbs, on the edges by default", () => {
    const { markup } = priceView(start);
    expect(markup).toMatch(
      /aria-label="Мінімальна ціна"[^>]*aria-valuemin="0" aria-valuemax="9900" aria-valuenow="0" aria-valuetext="від 0 грн"/,
    );
    expect(markup).toMatch(
      /aria-label="Максимальна ціна"[^>]*aria-valuemin="100" aria-valuemax="10000" aria-valuenow="10000" aria-valuetext="до 10000\+ грн"/,
    );
    expect(markup).toContain("left:0%");
    expect(markup).toContain("left:100%");
  });

  it("thumb positions follow the values; the dark part sits between them", () => {
    const { markup } = priceView(initialPriceDraft({ min: 500, max: 2500 }));
    expect(markup).toContain('aria-valuetext="від 500 грн"');
    expect(markup).toContain('aria-valuetext="до 2500 грн"');
    expect(markup).toContain("left:5%;width:20%");
  });

  it("fields send typing, and commit on blur", () => {
    const { tree, onDraft } = priceView(start);
    const min = byId(tree, "p-min");
    (min.props.onChange as (e: unknown) => void)({
      target: { value: "500" },
    });
    expect(onDraft).toHaveBeenLastCalledWith({
      type: "type",
      thumb: "min",
      text: "500",
    });
    (min.props.onBlur as () => void)();
    expect(onDraft).toHaveBeenLastCalledWith({ type: "commit", thumb: "min" });
  });

  it("«Скинути» appears only with an applied filter", () => {
    expect(priceView(start).markup).not.toContain("Скинути");
    const applied = { min: 500, max: null };
    const { tree, onReset } = priceView(initialPriceDraft(applied), applied);
    const reset = buttonByText(tree, "Скинути");
    expect(reset.props["aria-label"]).toBe("Скинути фільтр за ціною");
    (reset.props.onClick as () => void)();
    expect(onReset).toHaveBeenCalled();
  });
});

describe("applied filters: in the panel, never on the screen", () => {
  function chips(tree: ReactNode) {
    return elements(tree).filter(
      (element) =>
        element.type === "button" &&
        String(element.props["aria-label"] ?? "").startsWith("Скинути фільтр:"),
    );
  }

  it("price chip «× 500 – 2500 грн»; its ✕ removes the price only", () => {
    const { tree, onRemoveChip } = applied(price(500, 2500));
    const [chip] = chips(tree);
    expect(text(chip)).toBe("500 – 2500 грн");
    expect(chip?.props["aria-label"]).toBe(
      "Скинути фільтр: ціна 500 – 2500 грн",
    );
    (chip?.props.onClick as () => void)();
    expect(onRemoveChip).toHaveBeenCalledWith("price");
  });

  it("price chip for one side: «від 500 грн» / «до 2500 грн»", () => {
    expect(text(chips(applied(price(500, null)).tree)[0])).toBe("від 500 грн");
    expect(text(chips(applied(price(null, 2500)).tree)[0])).toBe("до 2500 грн");
  });

  it("a chip per brand; ✕ removes only that brand («Скинути» for all is at the panel's bottom)", () => {
    const filters = { ...price(null, 2000), brands: ["gunia", "barricade"] };
    const { tree, onRemoveChip } = applied(filters);
    const all = chips(tree);
    expect(all.map(text)).toEqual(["Gunia", "Barricade", "до 2000 грн"]);
    (all[1]?.props.onClick as () => void)();
    expect(onRemoveChip).toHaveBeenCalledWith("brand:barricade");
    expect(onRemoveChip).toHaveBeenCalledTimes(1);
    expect(() => buttonByText(tree, "Скинути все")).toThrow();
  });

  it("one active filter: its chip under «Застосовані фільтри»", () => {
    const { tree, markup } = applied({ ...NO_FILTERS, brands: ["gunia"] });
    expect(chips(tree)).toHaveLength(1);
    expect(markup).toContain("Застосовані фільтри");
  });

  it("no block without filters", () => {
    expect(applied(NO_FILTERS).markup).toBe("");
  });

  it("the results never show the chips themselves", () => {
    const { props } = results([card("a", 900)], {
      ...price(null, 2000),
      brands: ["gunia"],
    });
    const markup = renderToString(
      <MemoryRouter>
        <CatalogResults {...props} />
      </MemoryRouter>,
    );
    expect(markup).toContain("Товар a");
    expect(markup).not.toContain("Скинути фільтр:");
    expect(markup).not.toContain("Gunia");
  });

  it("nothing passes: «Немає одягу за цими фільтрами» and «Скинути все»", () => {
    const { tree, props, onResetAll } = results([], price(500, 600));
    const markup = renderToString(<CatalogResults {...props} />);
    expect(markup).toContain("Немає одягу за цими фільтрами");
    expect(markup).not.toContain("Товарів поки немає");
    (buttonByText(tree, "Скинути все").props.onClick as () => void)();
    expect(onResetAll).toHaveBeenCalled();
  });
});

describe("brand group", () => {
  it("collapsed («Усі»); with chosen brands still collapsed, named and counted on its heading row", () => {
    const closed = panel(NO_PRICE_RANGE);
    expect(closed).toMatch(
      /id="f-brand-button"[^>]*aria-expanded="false"[^>]*aria-controls="f-brand-body"/,
    );
    expect(closed).not.toContain('type="checkbox"');

    const chosen = panel(NO_PRICE_RANGE, { selected: ["gunia", "barricade"] });
    expect(chosen).toMatch(/id="f-brand-button"[^>]*aria-expanded="false"/);
    expect(chosen).toMatch(
      /Бренд<span[^>]*> · 2<\/span><\/span><span[^>]*><span[^>]*>Gunia, Barricade<\/span>/,
    );
    expect(chosen).not.toContain('type="checkbox"');
  });

  it("the toggle of the group is its heading row", () => {
    const onToggle = vi.fn();
    const tree = FilterGroupView({
      id: "b",
      title: "Бренд",
      icon: null,
      summary: null,
      empty: "Усі",
      open: false,
      onToggle,
      reduceMotion: true,
      children: null,
    });
    (byId(tree, "b-button").props.onClick as () => void)();
    expect(onToggle).toHaveBeenCalled();
  });

  it("no brands: the group is not shown; loading: «Завантаження…»", () => {
    expect(panel(NO_PRICE_RANGE, { brands: [] })).not.toContain("Бренд");
    const loading = BrandFilterView({
      id: "b",
      options: null,
      selected: [],
      onToggle: () => {},
      ...LIST_STATE,
    });
    expect(renderToString(loading)).toContain("Завантаження…");
  });

  it("a fieldset with legend «Бренд», a labelled checkbox per brand with its count", () => {
    const markup = renderToString(
      <BrandFilterView
        id="b"
        options={BRANDS}
        selected={["gunia"]}
        onToggle={() => {}}
        {...LIST_STATE}
      />,
    );
    expect(markup).toMatch(/<fieldset[^>]*><legend[^>]*>Бренд<\/legend>/);
    expect(markup).toMatch(
      /<label for="b-barricade"[^>]*><input id="b-barricade" type="checkbox"[^>]*\/>.*Barricade.*\(2\)/,
    );
    expect(markup).toMatch(/id="b-gunia" type="checkbox"[^>]*checked=""/);
    expect(markup).not.toMatch(/id="b-barricade" type="checkbox"[^>]*checked/);
    // Sorted: Barricade before Gunia.
    expect(markup.indexOf("Barricade")).toBeLessThan(markup.indexOf("Gunia"));
  });

  it("a click on a brand toggles it (the page adds or removes it in the URL)", () => {
    const onToggle = vi.fn();
    const tree = BrandFilterView({
      id: "b",
      options: BRANDS,
      selected: [],
      onToggle,
      ...LIST_STATE,
    });
    (byId(tree, "b-gunia").props.onChange as () => void)();
    expect(onToggle).toHaveBeenCalledWith("gunia");
  });

  /** 15 brands: «Бренд 10» … «Бренд 24» — more than 8 (button) and 12 (search). */
  const MANY = brandOptions(
    Array.from({ length: 15 }, (_, i) => ({ brandName: `Бренд ${i + 10}` })),
  );
  function list(
    expanded: boolean,
    extra: { selected?: string[]; query?: string } = {},
  ) {
    const onToggle = vi.fn();
    const onToggleExpanded = vi.fn();
    const props = {
      id: "b",
      options: MANY,
      selected: extra.selected ?? [],
      onToggle,
      expanded,
      onToggleExpanded,
      query: extra.query ?? "",
      onQuery: vi.fn(),
    };
    return {
      tree: BrandFilterView(props),
      markup: renderToString(<BrandFilterView {...props} />),
      onToggle,
      onToggleExpanded,
    };
  }
  const checkboxes = (markup: string) =>
    markup.match(/type="checkbox"/g)?.length ?? 0;

  it("collapsed: the first 8 and «Показати всі (15)» with aria-expanded=false", () => {
    const { tree, markup, onToggleExpanded } = list(false);
    expect(checkboxes(markup)).toBe(8);
    const button = buttonByText(tree, "Показати всі (15)");
    expect(button.props["aria-expanded"]).toBe(false);
    expect(button.props["aria-controls"]).toBe("b-list");
    expect(markup).toContain('id="b-list"');
    (button.props.onClick as () => void)();
    expect(onToggleExpanded).toHaveBeenCalledTimes(1);
  });

  it("«Показати всі» shows the full list, still one column, and turns into «Згорнути»", () => {
    const { tree, markup } = list(true);
    expect(checkboxes(markup)).toBe(15);
    // no column switch any more: the list has neither data-expanded nor a column width
    const listTag = markup.match(/<div id="b-list"[^>]*>/)?.[0] ?? "";
    expect(listTag).not.toContain("data-expanded");
    expect(listTag).not.toContain("--brand-name-width");
    expect(listTag).not.toContain("style=");
    // the search stays above the list
    expect(markup.indexOf('id="b-search"')).toBeLessThan(
      markup.indexOf('id="b-list"'),
    );
    const button = buttonByText(tree, "Згорнути");
    expect(button.props["aria-expanded"]).toBe(true);
    expect(markup).not.toContain("Показати всі");
  });

  it("«Згорнути» keeps chosen brands visible, even beyond the first 8", () => {
    const chosen = MANY[13]?.key ?? "";
    const { markup } = list(false, { selected: [chosen] });
    expect(checkboxes(markup)).toBe(9);
    expect(markup).toMatch(
      new RegExp(`id="b-${chosen}" type="checkbox"[^>]*checked=""`),
    );
  });

  it("choosing a brand does not collapse the list", () => {
    const { tree, onToggle, onToggleExpanded } = list(true);
    const key = MANY[12]?.key ?? "";
    (byId(tree, `b-${key}`).props.onChange as () => void)();
    expect(onToggle).toHaveBeenCalledWith(key);
    expect(onToggleExpanded).not.toHaveBeenCalled();
    // The next render with the brand chosen is still the full list.
    expect(checkboxes(list(true, { selected: [key] }).markup)).toBe(15);
  });

  it("more than 12 brands: a labelled «Знайти бренд» field with a magnifier", () => {
    const { markup } = list(false);
    expect(markup).toMatch(/<label for="b-search"[^>]*>Знайти бренд<\/label>/);
    expect(markup).toMatch(
      /<svg[^>]*aria-hidden="true"[^>]*>[\s\S]*<label for="b-search"/,
    );
    expect(markup).toMatch(/id="b-search" type="search"/);
    // 12 or fewer: no search.
    const few = renderToString(
      <BrandFilterView
        id="b"
        options={MANY.slice(0, 12)}
        selected={[]}
        onToggle={() => {}}
        {...LIST_STATE}
      />,
    );
    expect(few).not.toContain("Знайти бренд");
  });

  it("search filters the whole list, ignoring case, and announces the count", () => {
    const { markup } = list(false, { query: "  бРЕНД 2" });
    // «Бренд 20» … «Бренд 24».
    expect(checkboxes(markup)).toBe(5);
    expect(markup).toMatch(/aria-live="polite">Знайдено брендів: 5</);
    expect(markup).not.toContain("Показати всі");
  });

  it("search with no match: «Нічого не знайдено»", () => {
    const { markup } = list(true, { query: "zzz" });
    expect(checkboxes(markup)).toBe(0);
    expect(markup).toContain("Нічого не знайдено");
    expect(markup).toContain("Знайдено брендів: 0");
  });
});

describe("panel header and footer", () => {
  it("«ФІЛЬТРИ · N» and «Застосовані фільтри» at the top only when something is active", () => {
    const none = panel(NO_PRICE_RANGE);
    expect(none).not.toContain("Застосовані фільтри");
    expect(none).toMatch(/<h2 id="f-title"[^>]*>Фільтри<\/h2>/);
    const withChip = panel(NO_PRICE_RANGE, {
      chips: filterChips(
        { ...NO_FILTERS, brands: ["gunia"], minPrice: 500, maxPrice: null },
        BRANDS,
      ),
    });
    expect(withChip).toMatch(
      /<h2 id="f-title"[^>]*>Фільтри<span[^>]*> <!-- -->· 2<\/span><\/h2>/,
    );
    expect(withChip).toContain("Застосовані фільтри");
    expect(withChip.indexOf("Застосовані фільтри")).toBeLessThan(
      withChip.indexOf("Ціна"),
    );
  });

  it("«Скинути» (every filter off, the panel stays open) and «Показати N» (closes it) at the bottom", () => {
    const onClose = vi.fn();
    const onResetAll = vi.fn();
    const tree = FilterPanelFooter({
      resultCount: 12,
      resultsPending: false,
      onReset: onResetAll,
      onShow: onClose,
    });
    (buttonByText(tree, "Скинути").props.onClick as () => void)();
    expect(onResetAll).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    (buttonByText(tree, "Показати 12 товарів").props.onClick as () => void)();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onResetAll).toHaveBeenCalledTimes(1);
  });

  it("while the count is worked out: «Показати…» with a spinner, aria-busy", () => {
    const pending = panel(NO_PRICE_RANGE, { resultsPending: true });
    expect(pending).toMatch(
      /aria-busy="true"[^>]*><span class="[^"]*" aria-hidden="true"><\/span>Показати…<\/button>/,
    );
    expect(pending).not.toContain("Показати 12 товарів");
  });

  it("«Показати 12 товарів» at the bottom on every size (drawer and column)", () => {
    expect(panel(NO_PRICE_RANGE)).toContain("Показати 12 товарів");
    expect(panel(NO_PRICE_RANGE, { isDrawer: true })).toContain(
      "Показати 12 товарів",
    );
  });

  it("the panel starts narrow: «Показати всі» is not remembered between openings", () => {
    expect(panel(NO_PRICE_RANGE)).toContain('data-expanded="false"');
  });
});

describe("«Показати всі» in the panel (CatalogPage.module.css)", () => {
  // Vitest does not load CSS: the rules are read as text, from the file the app uses.
  const css = readFileSync(
    "src/features/catalog/CatalogPage.module.css",
    "utf8",
  );
  const tokens = readFileSync("src/shared/tokens.css", "utf8");
  const rule = (selector: string) => {
    const start = css.indexOf(`${selector} {`);
    return start < 0 ? "" : css.slice(start, css.indexOf("}", start));
  };

  it("does not change the panel's width or add columns", () => {
    expect(css).not.toMatch(/\.panel\[data-expanded="true"\] \{/);
    expect(
      rule('.panel[data-layout="column"][data-expanded="true"]'),
    ).not.toContain("width");
    expect(css).not.toContain(".brandOptions[data-expanded");
    expect(css).not.toContain("grid-template-columns: repeat(\n    auto-fill");
    for (const gone of [
      "--filter-panel-width-expanded",
      "--brand-column-min",
      "--brand-max-columns",
      "--brand-name-width",
    ]) {
      expect(css + tokens).not.toContain(gone);
    }
    const options = rule(".brandOptions");
    expect(options).toContain("flex-direction: column");
  });

  it("on a laptop, expanded, the column is not sticky and has no own scroll", () => {
    const expanded = rule('.panel[data-layout="column"][data-expanded="true"]');
    expect(expanded).toContain("position: static");
    expect(expanded).toContain("max-height: none");
    expect(expanded).toContain("overflow: visible");
    // collapsed it stays the sticky column with its own height
    const column = rule('.panel[data-layout="column"]');
    expect(column).toContain("position: sticky");
    expect(column).toContain("max-height:");
  });

  it("the drawer keeps scrolling inside, with «Показати N товарів» stuck at its bottom", () => {
    expect(rule(".panel")).toContain("overflow-y: auto");
    expect(rule(".panelFooter")).toContain("position: sticky");
  });
});

describe("brands in the filter follow the published cards", () => {
  // The filter and the tiles get the same `options`: brandOptions() of GET /api/feed, which
  // has only Published cards (CatalogPage). A publish or an unpublish in the cabinet refetches
  // the feed (refreshAfterPublishChange), so the next render is the new list.
  const feedCard = (id: string, brandName: string) => ({ brandName, id });
  const filter = (items: { brandName: string }[]) =>
    renderToString(
      <BrandFilterView
        id="p"
        options={brandOptions(items)}
        selected={[]}
        onToggle={() => {}}
        expanded={false}
        onToggleExpanded={() => {}}
        query=""
        onQuery={() => {}}
      />,
    );

  it("a brand appears with its first published card and goes with its last", () => {
    const before = [feedCard("m1", "MINT")];
    expect(filter(before)).not.toContain("Gunia");

    const published = [...before, feedCard("g1", "Gunia")];
    expect(filter(published)).toMatch(
      />Gunia<\/span><span[^>]*>[^<]*1[^<]*<\/span>/,
    );
    expect(brandOptions(published)).toContainEqual({
      key: "gunia",
      label: "Gunia",
      count: 1,
    });

    const unpublished = published.filter((item) => item.id !== "g1");
    expect(filter(unpublished)).not.toContain("Gunia");
  });

  it("a registered and a demo brand of the same name are one entry", () => {
    expect(
      brandOptions([
        feedCard("a", "BEVZA (demo)"),
        feedCard("b", "bevza  (DEMO)"),
      ]),
    ).toEqual([{ key: "bevza (demo)", label: "BEVZA (demo)", count: 2 }]);
  });

  it("no published brands at all: no «Бренд» group", () => {
    expect(panel(NO_PRICE_RANGE, { brands: [] })).not.toContain(
      "f-brand-button",
    );
  });
});
