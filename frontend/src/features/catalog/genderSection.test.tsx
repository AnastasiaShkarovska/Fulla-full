import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { FeedCard } from "../../api/types";
import {
  CategoryList,
  categoryHref,
} from "../../shared/CategoryMenu/CategoryMenu";
import { GenderTabs } from "../../shared/GenderTabs/GenderTabs";
import { sectionCategories, type Section } from "../../shared/genders";
import {
  countActiveFilters,
  filterCatalog,
  parseFilters,
  withoutFilters,
} from "./catalog";
import { filterParams, withFiltersApplied } from "./filterState";
import { SectionCategories } from "./SectionCategories";

function card(
  id: string,
  gender: FeedCard["gender"],
  category: FeedCard["category"],
): FeedCard {
  return {
    id,
    name: `Товар ${id}`,
    brandName: "Goldi",
    priceUah: 1000,
    photoUrl: "https://cdn.goldi.ua/a.jpg",
    productUrl: "https://goldi.ua/a",
    category,
    gender,
  };
}

const CATALOGUE: FeedCard[] = [
  card("dress", "WOMEN", "dresses"),
  card("skirt", "WOMEN", "skirts"),
  card("shirt", "MEN", "shirts"),
  card("hoodie", "UNISEX", "knitwear"),
];

/** Every element of a tree whose props match, walking function components by calling them. */
function findAll(
  node: ReactNode,
  match: (element: ReactElement<Record<string, unknown>>) => boolean,
): ReactElement<Record<string, unknown>>[] {
  const found: ReactElement<Record<string, unknown>>[] = [];
  const visit = (current: ReactNode): void => {
    if (Array.isArray(current)) {
      current.forEach(visit);
      return;
    }
    if (!isValidElement<Record<string, unknown>>(current)) return;
    if (match(current)) found.push(current);
    visit(current.props.children as ReactNode);
  };
  visit(node);
  return found;
}

describe("«ЖІНОЧЕ» / «ЧОЛОВІЧЕ» tabs", () => {
  it("are two big tabs; the active one is pressed", () => {
    const html = renderToString(
      <GenderTabs section="women" onSelect={() => undefined} />,
    );
    expect(html).toContain('aria-pressed="true" data-section="women">Жіноче');
    expect(html).toContain('aria-pressed="false" data-section="men">Чоловіче');
    expect(html).not.toContain("Оберіть розділ");
  });

  it("offer to choose while no section was ever chosen", () => {
    const html = renderToString(
      <GenderTabs section={null} onSelect={() => undefined} offer />,
    );
    expect(html).toContain("Показуємо все. Оберіть розділ");
    expect(html).not.toContain('aria-pressed="true"');
  });

  it("a tab chooses its section; the active tab again shows all cards", () => {
    const onSelect = vi.fn<(section: Section | null) => void>();
    const buttons = findAll(
      GenderTabs({ section: "women", onSelect }),
      (element) => element.type === "button",
    );
    (buttons[1]!.props.onClick as () => void)();
    (buttons[0]!.props.onClick as () => void)();
    expect(onSelect.mock.calls).toEqual([["men"], [null]]);
  });
});

describe("the switch changes the list of categories", () => {
  function pills(section: Section | null): string[] {
    return findAll(
      SectionCategories({
        categories: sectionCategories(CATALOGUE, section),
        selected: [],
        onToggle: () => undefined,
      }),
      (element) => element.type === "button",
    ).map((element) => String(element.props["data-category"]));
  }

  it("«Жіноче» shows the women's and unisex categories, «Чоловіче» the men's", () => {
    expect(pills("women")).toEqual(["knitwear", "dresses", "skirts"]);
    expect(pills("men")).toEqual(["shirts", "knitwear"]);
    expect(pills(null)).toEqual(["shirts", "knitwear", "dresses", "skirts"]);
  });

  it("the header menu lists the section's categories and its links keep the section", () => {
    const html = renderToString(
      <MemoryRouter>
        <CategoryList
          categories={sectionCategories(CATALOGUE, "men")}
          section="men"
        />
      </MemoryRouter>,
    );
    expect(html).toContain('href="/?gender=men&amp;category=shirts"');
    expect(html).not.toContain("dresses");
    expect(categoryHref("dresses")).toBe("/?category=dresses");
  });
});

describe("?gender= in the catalogue filters", () => {
  it("men see no women's cards; unisex cards are in both sections", () => {
    const ids = (query: string) =>
      filterCatalog(CATALOGUE, parseFilters(new URLSearchParams(query))).map(
        (item) => item.id,
      );
    expect(ids("gender=men")).toEqual(["shirt", "hoodie"]);
    expect(ids("gender=women")).toEqual(["dress", "skirt", "hoodie"]);
    expect(ids("")).toEqual(["dress", "skirt", "shirt", "hoodie"]);
    expect(ids("gender=men&category=knitwear")).toEqual(["hoodie"]);
    // An unknown value is no section.
    expect(ids("gender=kids")).toHaveLength(4);
  });

  it("is a section, not a filter: no badge count, kept by «Скинути все», in the URL", () => {
    const params = new URLSearchParams("gender=women&maxPrice=2000");
    const filters = parseFilters(params);
    expect(filters.gender).toBe("women");
    expect(countActiveFilters(filters)).toBe(1);
    expect(withoutFilters(params).toString()).toBe("gender=women");
    expect(filterParams(filters).toString()).toBe("gender=women&maxPrice=2000");
    expect(
      withFiltersApplied(
        new URLSearchParams("gender=men&sort=newest"),
        filters,
      ).toString(),
    ).toBe("sort=newest&gender=women&maxPrice=2000");
    // Filters parsed without a section compare equal to the older shape.
    expect(parseFilters(new URLSearchParams(""))).not.toHaveProperty("gender");
  });
});
