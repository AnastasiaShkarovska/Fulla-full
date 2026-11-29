import { describe, expect, it } from "vitest";
import {
  ALL_UKRAINE,
  CITIES,
  REGIONS,
  cityNames,
  parseSelection,
  readCitySelection,
  saveCitySelection,
  searchCities,
  selectionCityKeys,
  selectionIn,
  selectionLabel,
  selectionToString,
  sortCityKeys,
} from "./cities";
import { memoryStorage } from "./testStorage";

describe("city directory (data-model.md §2.7)", () => {
  it("has 24 regions and Kyiv as its own region, each with its cities", () => {
    expect(REGIONS).toHaveLength(25);
    expect(REGIONS[0]).toMatchObject({ key: "kyiv-city", name: "м. Київ" });
    for (const region of REGIONS) {
      const cities = CITIES.filter((city) => city.regionKey === region.key);
      expect(cities.length, region.key).toBeGreaterThanOrEqual(1);
      expect(cities.length, region.key).toBeLessThanOrEqual(5);
    }
    const keys = [...CITIES, ...REGIONS].map((item) => item.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(CITIES.find((city) => city.key === "lviv")).toMatchObject({
      name: "Львів",
      regionKey: "lvivska",
      in: "у Львові",
    });
  });

  it("sorts keys in directory order and names them", () => {
    expect(sortCityKeys(["lviv", "kyiv", "lviv", "atlantis"])).toEqual([
      "kyiv",
      "lviv",
    ]);
    expect(cityNames(["lviv", "kyiv"])).toBe("Київ, Львів");
    expect(cityNames([])).toBeNull();
  });

  it("finds cities by their name or their region, any case", () => {
    expect(searchCities("льв").map((city) => city.key)).toEqual([
      "lviv",
      "drohobych",
      "stryi",
      "sheptytskyi",
      "truskavets",
    ]);
    expect(searchCities("ІРПІН").map((city) => city.key)).toEqual(["irpin"]);
    expect(searchCities("черв").map((city) => city.key)).toContain(
      "sheptytskyi",
    );
  });
});

describe("the buyer's place", () => {
  it("a city, a region or all of Ukraine; unknown values mean all of Ukraine", () => {
    expect(parseSelection("city:lviv")).toEqual({ kind: "city", key: "lviv" });
    expect(parseSelection("region:lvivska")).toEqual({
      kind: "region",
      key: "lvivska",
    });
    for (const raw of [
      null,
      "",
      "all",
      "city:atlantis",
      "region:lviv",
      "lviv",
    ]) {
      expect(parseSelection(raw)).toEqual(ALL_UKRAINE);
    }
    expect(selectionToString({ kind: "city", key: "lviv" })).toBe("city:lviv");
  });

  it("a region covers all its cities", () => {
    expect(selectionCityKeys({ kind: "region", key: "lvivska" })).toEqual([
      "lviv",
      "drohobych",
      "stryi",
      "sheptytskyi",
      "truskavets",
    ]);
    expect(selectionCityKeys({ kind: "city", key: "lviv" })).toEqual(["lviv"]);
    expect(selectionCityKeys(ALL_UKRAINE)).toEqual([]);
  });

  it("labels the header button and the badge", () => {
    expect(selectionLabel({ kind: "city", key: "lviv" }, "Уся Україна")).toBe(
      "Львів",
    );
    expect(
      selectionLabel({ kind: "region", key: "lvivska" }, "Уся Україна"),
    ).toBe("Львівська обл.");
    expect(selectionLabel(ALL_UKRAINE, "Уся Україна")).toBe("Уся Україна");
    expect(selectionIn({ kind: "city", key: "lviv" })).toBe("у Львові");
    expect(selectionIn({ kind: "region", key: "lvivska" })).toBe(
      "у Львівській обл.",
    );
    expect(selectionIn(ALL_UKRAINE)).toBeNull();
  });

  it("is remembered in the browser between reloads (never in the URL)", () => {
    const storage = memoryStorage();
    expect(readCitySelection(storage)).toEqual(ALL_UKRAINE);
    saveCitySelection({ kind: "region", key: "odeska" }, storage);
    // a new page load reads the same storage
    expect(readCitySelection(storage)).toEqual({
      kind: "region",
      key: "odeska",
    });
    expect(storage.getItem("fulla.city.v1")).toBe("region:odeska");
  });
});
