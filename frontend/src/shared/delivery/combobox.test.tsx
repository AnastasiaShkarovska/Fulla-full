import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Found, NpCity } from "../../api/types";
import { checkoutTexts as t } from "../messages.uk";
import { ComboboxView } from "./Combobox";
import { comboboxKey, splitMatch } from "./comboboxKeys";
import { DeliveryFields } from "./DeliveryFields";
import { cityPatch, EMPTY_DELIVERY, type DeliveryValues } from "./deliveryForm";
import { POPULAR_CITY_NAMES, popularCityOf } from "./npCities";

// «Місто» and «Відділення / поштомат»: a combobox (our list on focus, typing filters it,
// ↑ ↓ Enter Esc Tab), on /checkout and in «Дані для доставки».

const kyiv: NpCity = { ref: "ref-kyiv", name: "Київ", area: "Київська" };
const lviv: NpCity = { ref: "ref-lviv", name: "Львів", area: "Львівська" };
const found = (...items: NpCity[]): Found<NpCity> => ({ items, mock: false });

type AnyProps = Record<string, unknown> & { children?: ReactNode };

function find(
  node: ReactNode,
  test: (element: ReactElement<AnyProps>) => boolean,
): ReactElement<AnyProps> | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = find(child, test);
      if (hit) return hit;
    }
    return undefined;
  }
  if (!isValidElement<AnyProps>(node)) return undefined;
  if (test(node)) return node;
  return find(node.props.children, test);
}

const viewProps = {
  id: "c",
  label: "Місто",
  name: "np-settlement-search",
  value: "",
  options: [
    { key: kyiv.ref, label: kyiv.name, meta: "Київська обл." },
    { key: lviv.ref, label: lviv.name, meta: "Львівська обл." },
  ],
  status: "ready" as const,
  query: "",
  open: true,
  active: -1,
  onOpen: () => {},
  onClose: () => {},
  onType: () => {},
  onKey: () => {},
  onChoose: () => {},
  onHover: () => {},
  onRetry: () => {},
};

/** DeliveryFields with the Nova Poshta answers already in the cache. */
function renderFields(
  values: DeliveryValues,
  cache: [string, Found<NpCity>][],
) {
  const client = new QueryClient();
  for (const [q, data] of cache) client.setQueryData(["np-cities", q], data);
  return renderToString(
    <QueryClientProvider client={client}>
      <DeliveryFields values={values} errors={{}} update={() => {}} />
    </QueryClientProvider>,
  );
}

describe("the keyboard", () => {
  const closed = { open: false, active: -1 };
  const open = { open: true, active: -1 };

  it("↓ / ↑ open the list, then move through it round", () => {
    expect(comboboxKey(closed, "ArrowDown", 3)).toEqual({
      state: open,
      preventDefault: true,
    });
    expect(comboboxKey(open, "ArrowDown", 3).state.active).toBe(0);
    expect(
      comboboxKey({ open: true, active: 0 }, "ArrowDown", 3).state.active,
    ).toBe(1);
    expect(
      comboboxKey({ open: true, active: 2 }, "ArrowDown", 3).state.active,
    ).toBe(0);
    expect(comboboxKey(open, "ArrowUp", 3).state.active).toBe(2);
    expect(
      comboboxKey({ open: true, active: 0 }, "ArrowUp", 3).state.active,
    ).toBe(2);
  });

  it("Enter takes the highlighted option; with none it does nothing", () => {
    expect(comboboxKey({ open: true, active: 1 }, "Enter", 3)).toEqual({
      state: closed,
      pick: 1,
      preventDefault: true,
    });
    expect(comboboxKey(open, "Enter", 3)).toEqual({
      state: open,
      preventDefault: false,
    });
  });

  it("Esc closes the list", () => {
    expect(comboboxKey({ open: true, active: 1 }, "Escape", 3)).toEqual({
      state: closed,
      preventDefault: true,
    });
    expect(comboboxKey(closed, "Escape", 3).preventDefault).toBe(false);
  });

  it("Tab takes the highlighted option and lets the focus go on; with none it only closes", () => {
    expect(comboboxKey({ open: true, active: 0 }, "Tab", 3)).toEqual({
      state: closed,
      pick: 0,
      preventDefault: false,
    });
    expect(comboboxKey(open, "Tab", 3)).toEqual({
      state: closed,
      preventDefault: false,
    });
  });
});

describe("the combobox markup", () => {
  it("the ARIA combobox pattern; the browser's autofill off; no city / address in the name", () => {
    const html = renderToString(<ComboboxView {...viewProps} active={1} />);
    const input = /<input [^>]*>/.exec(html)?.[0] ?? "";
    expect(input).toContain('id="c"');
    expect(input).toContain('name="np-settlement-search"');
    expect(input).toContain('role="combobox"');
    expect(html).toContain('autoComplete="off"');
    expect(html).toContain('aria-autocomplete="list"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-controls="c-list"');
    expect(html).toContain('aria-activedescendant="c-list-1"');
    expect(html).toMatch(/<ul id="c-list"[^>]*role="listbox"/);
    expect(html).toMatch(
      /<li id="c-list-1"[^>]*role="option" aria-selected="true"/,
    );
    expect(html).toMatch(
      /<li id="c-list-0"[^>]*role="option" aria-selected="false"/,
    );
  });

  it("a focus or a click on the field opens the list; leaving it closes it", () => {
    const onOpen = vi.fn();
    const onClose = vi.fn();
    const input = find(
      ComboboxView({ ...viewProps, open: false, onOpen, onClose }),
      (e) => e.type === "input",
    );
    (input?.props.onFocus as () => void)();
    (input?.props.onClick as () => void)();
    (input?.props.onBlur as () => void)();
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledTimes(1);
    const closedHtml = renderToString(
      <ComboboxView {...viewProps} open={false} />,
    );
    expect(closedHtml).toMatch(/class="[^"]*_popup_[^"]*" hidden=""/);
    expect(closedHtml).toContain('aria-expanded="false"');
  });

  it("an option clicked is chosen; the match in bold, the region in grey under the name", () => {
    const onChoose = vi.fn();
    const option = find(
      ComboboxView({ ...viewProps, onChoose }),
      (e) => e.props.role === "option" && e.props.id === "c-list-1",
    );
    (option?.props.onClick as () => void)();
    expect(onChoose).toHaveBeenCalledWith(1);
    expect(splitMatch("Львів", "льв")).toEqual({
      before: "",
      match: "Льв",
      after: "ів",
    });
    expect(splitMatch("Відділення №12", "12").match).toBe("12");
    const html = renderToString(<ComboboxView {...viewProps} query="Льв" />);
    expect(html).toMatch(
      /<strong>Льв<\/strong>ів<\/span><span class="[^"]*_optionMeta_[^"]*">Львівська обл\.<\/span>/,
    );
  });

  it("the states: «Шукаємо…», «Нічого не знайдено», a failure with «Спробувати ще раз»", () => {
    expect(
      renderToString(<ComboboxView {...viewProps} status="loading" />),
    ).toContain(`role="status">${t.searching}</p>`);
    expect(
      renderToString(<ComboboxView {...viewProps} options={[]} />),
    ).toContain(`role="status">${t.nothingFound}</p>`);
    const onRetry = vi.fn();
    const failed = ComboboxView({ ...viewProps, status: "error", onRetry });
    expect(renderToString(failed)).toContain(t.listFailed);
    (find(failed, (e) => e.type === "button")?.props.onClick as () => void)();
    expect(onRetry).toHaveBeenCalled();
  });

  it("the list: a white card with the fields' border and a shadow, ≤ 320px, scrolled inside", () => {
    const css = readFileSync("src/shared/delivery/Combobox.module.css", "utf8");
    const popup = /\n\.popup \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(popup).toContain("position: absolute;");
    expect(popup).toContain("max-height: 320px;");
    expect(popup).toContain("overflow-y: auto;");
    expect(popup).toContain("background-color: var(--color-surface);");
    expect(popup).toContain(
      "border: var(--border-width) solid var(--color-border);",
    );
    expect(popup).toContain("box-shadow:");
  });
});

describe("the city field", () => {
  it("empty: «Популярні міста» in their order, refs from the Nova Poshta search", () => {
    const html = renderFields(EMPTY_DELIVERY, [
      ["Київ", found(kyiv)],
      ["Львів", found(lviv)],
    ]);
    expect(html).toContain(`>${t.popularCities}</p>`);
    expect(html).toMatch(
      /id="[^"]*-list-0"[^>]*><span[^>]*>Київ<\/span><span[^>]*>Київська обл\.<\/span>/,
    );
    expect(html).toMatch(/id="[^"]*-list-1"[^>]*><span[^>]*>Львів<\/span>/);
    expect(POPULAR_CITY_NAMES).toHaveLength(20);
    expect(POPULAR_CITY_NAMES.slice(0, 5)).toEqual([
      "Київ",
      "Львів",
      "Одеса",
      "Дніпро",
      "Харків",
    ]);
  });

  it("typed: the search over all the settlements instead, the match in bold, no «Популярні міста»", () => {
    const html = renderFields({ ...EMPTY_DELIVERY, cityName: "Льв" }, [
      [
        "Льв",
        found(lviv, { ref: "ref-lv2", name: "Львівка", area: "Житомирська" }),
      ],
    ]);
    expect(html).not.toContain(t.popularCities);
    expect(html).toContain("<strong>Льв</strong>ів");
    expect(html).toContain("<strong>Льв</strong>івка");
    expect(html).toContain("Житомирська обл.");
  });

  it("the popular city is the one of that name, of its own region rather than a village", () => {
    const village: NpCity = { ref: "v", name: "Миколаїв", area: "Львівська" };
    const city: NpCity = { ref: "c", name: "Миколаїв", area: "Миколаївська" };
    expect(popularCityOf("Миколаїв", [village, city])).toBe(city);
    expect(
      popularCityOf("Луцьк", [{ ref: "l", name: "Луцьк", area: "Волинська" }])
        ?.ref,
    ).toBe("l");
    expect(
      popularCityOf("Суми", [{ ref: "x", name: "Сумівка", area: "Сумська" }]),
    ).toBeUndefined();
  });

  it("a city chosen: its ref and name; the old warehouse is gone", () => {
    expect(cityPatch(lviv)).toEqual({
      cityRef: "ref-lviv",
      cityName: "Львів",
      warehouseRef: "",
      warehouseName: "",
    });
  });

  it("not chosen: «Оберіть місто зі списку» under the field", () => {
    const client = new QueryClient();
    const html = renderToString(
      <QueryClientProvider client={client}>
        <DeliveryFields
          values={EMPTY_DELIVERY}
          errors={{ cityRef: "DELIVERY_INVALID" }}
          update={() => {}}
        />
      </QueryClientProvider>,
    );
    expect(html).toContain(`>${t.cityNotChosen}</p>`);
  });

  it("the warehouse: a combobox too, with the chosen one in the field", () => {
    const html = renderFields(
      {
        ...EMPTY_DELIVERY,
        cityRef: "ref-lviv",
        cityName: "Львів",
        warehouseRef: "w1",
        warehouseName: "Відділення №1: вул. Городоцька, 1",
      },
      [],
    );
    const branch =
      [...html.matchAll(/<input [^>]*>/g)]
        .map((m) => m[0])
        .find((tag) => tag.includes('name="np-branch-search"')) ?? "";
    expect(branch).toContain('role="combobox"');
    expect(branch).toContain('value="Відділення №1: вул. Городоцька, 1"');
  });
});
