import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import {
  CityPickerPanel,
  nextActive,
  pickerItems,
  pickerOptions,
} from "./CityPicker";

describe("city picker list", () => {
  it("starts with «Уся Україна», then each region as a header with «Уся …» and its cities", () => {
    const items = pickerItems("");
    expect(items[0]).toMatchObject({ kind: "option", label: "Уся Україна" });
    // m. Kyiv has one city: no «Уся м. Київ»
    expect(items.slice(1, 3).map((item) => item.label)).toEqual([
      "м. Київ",
      "Київ",
    ]);
    const lviv = items.findIndex((item) => item.label === "Львівська область");
    expect(items[lviv]?.kind).toBe("header");
    expect(items[lviv + 1]).toMatchObject({
      label: "Уся Львівська область",
      selection: { kind: "region", key: "lvivska" },
    });
    expect(items[lviv + 2]).toMatchObject({
      label: "Львів",
      selection: { kind: "city", key: "lviv" },
    });
  });

  it("searches cities and regions; a matching region stays whole", () => {
    const byRegion = pickerItems("львівська").map((item) => item.label);
    expect(byRegion).toEqual([
      "Львівська область",
      "Уся Львівська область",
      "Львів",
      "Дрогобич",
      "Стрий",
      "Шептицький (Червоноград)",
      "Трускавець",
    ]);
    const byCity = pickerItems("ірпін").map((item) => item.label);
    expect(byCity).toEqual(["Київська область", "Ірпінь"]);
    expect(pickerItems("атлантида")).toEqual([]);
  });

  it("arrows move over the options only, without wrapping", () => {
    const options = pickerOptions(pickerItems("ірпін"));
    expect(options).toHaveLength(1);
    expect(nextActive(0, "ArrowDown", 5)).toBe(1);
    expect(nextActive(4, "ArrowDown", 5)).toBe(4);
    expect(nextActive(0, "ArrowUp", 5)).toBe(0);
    expect(nextActive(2, "End", 5)).toBe(4);
    expect(nextActive(2, "a", 5)).toBeNull();
  });

  it("is a combobox over a grouped listbox; the chosen option is marked", () => {
    const html = renderToString(
      <CityPickerPanel
        id="c"
        query="льв"
        onQuery={vi.fn()}
        items={pickerItems("льв")}
        activeId="city-option-city-lviv"
        value={{ kind: "city", key: "lviv" }}
        onPick={vi.fn()}
        onHover={vi.fn()}
      />,
    );
    expect(html).toMatch(/role="combobox"[^>]*aria-controls="c-list"/);
    expect(html).toContain('aria-activedescendant="city-option-city-lviv"');
    expect(html).toMatch(/role="listbox"/);
    expect(html).toMatch(/role="group" aria-labelledby="city-region-lvivska"/);
    expect(html).toMatch(
      /id="city-option-city-lviv" role="option" aria-selected="true"/,
    );
  });
});
