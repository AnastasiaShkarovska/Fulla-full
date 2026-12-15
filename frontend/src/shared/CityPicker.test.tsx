import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { readFileSync } from "node:fs";
import {
  CityPickerPanel,
  nextActive,
  nextItem,
  popularCities,
  regionOfSelection,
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

const panel = (
  query: string,
  value: Parameters<typeof CityPickerPanel>[0]["value"],
  openRegion: string | null = null,
) =>
  renderToString(
    <CityPickerPanel
      id="c"
      query={query}
      onQuery={vi.fn()}
      items={pickerItems(query)}
      activeId={undefined}
      value={value}
      onPick={vi.fn()}
      onHover={vi.fn()}
      openRegion={openRegion}
      onToggleRegion={vi.fn()}
    />,
  );
const text = (html: string) => html.replace(/<[^>]+>/g, "|");

describe("city picker: the card (variant A)", () => {
  it("top to bottom: «Знайти місто», «Популярні» chips, «Уся Україна», the regions", () => {
    const html = panel("", { kind: "city", key: "kyiv" });
    expect(html).toContain('placeholder="Знайти місто"');
    const order = [
      "Знайти місто",
      "Популярні",
      "Київ",
      "Уся Україна",
      "Вінницька область",
    ].map((label) => html.indexOf(label));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).not.toContain('role="listbox"');
  });

  it("the chips: Київ, Львів, Одеса, Дніпро, Харків from the directory; the chosen one pressed", () => {
    expect(popularCities().map((city) => city.name)).toEqual([
      "Київ",
      "Львів",
      "Одеса",
      "Дніпро",
      "Харків",
    ]);
    const html = panel("", { kind: "city", key: "lviv" });
    const pressed = [
      ...html.matchAll(/aria-pressed="true"[^>]*>(.*?)<\/button>/g),
    ];
    expect(pressed).toHaveLength(1);
    expect(text(pressed[0]![1]!)).toContain("Львів");
  });

  it("a region opens in place: «Уся … область» first, then its cities; the chosen one marked", () => {
    const closed = panel("", { kind: "city", key: "lviv" });
    expect(closed).not.toContain("Дрогобич");
    expect(regionOfSelection({ kind: "city", key: "lviv" })).toBe("lvivska");
    expect(regionOfSelection({ kind: "all" })).toBeNull();
    const open = panel("", { kind: "city", key: "drohobych" }, "lvivska");
    expect(open).toMatch(
      /aria-expanded="true" aria-controls="c-region-lvivska"/,
    );
    const cities = open.slice(open.indexOf('id="c-region-lvivska"'));
    expect(cities.indexOf("Уся Львівська область")).toBeLessThan(
      cities.indexOf("Львів<"),
    );
    expect(cities).toMatch(/aria-pressed="true"[^>]*><span[^>]*>Дрогобич/);
  });

  it("typed text: the results instead of the chips, each city with its region under it", () => {
    const html = panel("ірпін", { kind: "all" });
    expect(html).not.toContain("Популярні");
    expect(html).toMatch(/role="combobox"[^>]*aria-controls="c-list"/);
    expect(html).toMatch(/Ірпінь<\/span><span[^>]*>Київська область/);
  });

  it("↑ / ↓ over the card's buttons; ↑ on the first goes back to the field", () => {
    expect(nextItem(0, "ArrowDown", 3)).toBe(1);
    expect(nextItem(2, "ArrowDown", 3)).toBe(2);
    expect(nextItem(0, "ArrowUp", 3)).toBe(-1);
    expect(nextItem(1, "End", 3)).toBe(2);
    expect(nextItem(1, "x", 3)).toBeNull();
  });

  it("the look: ~300px to the left of the button, white, 10px radius, a shadow, no frame; the chosen chip blue", () => {
    const css = readFileSync("src/shared/CityPicker.module.css", "utf8");
    const tokens = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokens).toContain("--city-popup-width: 300px;");
    expect(tokens).toContain("--city-popup-max-height: min(480px, 70vh);");
    expect(tokens).toContain("--city-popup-radius: 10px;");
    expect(tokens).toContain("--city-search-radius: 8px;");
    expect(tokens).toContain(
      "--city-chip-selected-background: var(--hero-cta-background);",
    );
    expect(css).toMatch(
      /@media \(min-width: 768px\) \{\s*\.popup \{[^}]*right: 0;[^}]*width: min\(var\(--city-popup-width\), calc\(100vw - 32px\)\);/,
    );
    const popup = /\n\.popup \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(popup).not.toMatch(/border:/);
    expect(popup).toContain("box-shadow: var(--city-popup-shadow);");
    expect(css).toMatch(/\.chip \{[^}]*border-radius: 999px;/);
    expect(css).toMatch(/\.search \{[^}]*border: 0;/);
    expect(css).toMatch(/\.scroll \{[^}]*overflow-y: auto;/);
    expect(css).toMatch(/\.fixed \{[^}]*flex-shrink: 0;/);
  });
});
