/**
 * The city directory (data-model.md §2.7) and the buyer's chosen place. The ONE source of the
 * directory is shared/cities.json: the frontend imports it here, and Maven copies the same file
 * to the backend's classpath, which checks the brands' store cities against it. A city is added
 * only by editing that file.
 */
import { useSyncExternalStore } from "react";
import directory from "./cities.json";
import {
  browserStorage,
  safeGet,
  safeSet,
  type KeyValueStorage,
} from "./storage";

export interface Region {
  key: string;
  /** «Львівська область». */
  name: string;
  /** «Львівська обл.» — the header button. */
  shortName: string;
  /** «у Львівській обл.» — «Магазин у Львівській обл.». */
  in: string;
}

export interface City {
  key: string;
  /** «Львів». */
  name: string;
  regionKey: string;
  /** «у Львові» — «Магазин у Львові». */
  in: string;
}

export const REGIONS: readonly Region[] = directory.regions;
export const CITIES: readonly City[] = directory.cities;

const CITY_BY_KEY = new Map(CITIES.map((city) => [city.key, city]));
const REGION_BY_KEY = new Map(REGIONS.map((region) => [region.key, region]));
/** Directory order: regions as listed, cities inside each (the backend sorts the same way). */
const CITY_ORDER = new Map(
  REGIONS.flatMap((region) =>
    CITIES.filter((city) => city.regionKey === region.key),
  ).map((city, index) => [city.key, index]),
);

export function cityByKey(key: string): City | undefined {
  return CITY_BY_KEY.get(key);
}

export function regionByKey(key: string): Region | undefined {
  return REGION_BY_KEY.get(key);
}

export function citiesOf(regionKey: string): City[] {
  return CITIES.filter((city) => city.regionKey === regionKey);
}

/** Known city keys, repeats dropped, in directory order. */
export function sortCityKeys(keys: readonly string[]): string[] {
  return [...new Set(keys)]
    .filter((key) => CITY_ORDER.has(key))
    .sort((a, b) => (CITY_ORDER.get(a) ?? 0) - (CITY_ORDER.get(b) ?? 0));
}

/** «Київ, Львів» for the cabinet; empty list → null (the caller says «Лише онлайн»). */
export function cityNames(keys: readonly string[]): string | null {
  const names = sortCityKeys(keys).map((key) => CITY_BY_KEY.get(key)?.name);
  return names.length === 0 ? null : names.join(", ");
}

/* ---------- Search (the profile's multi-select and the header picker) ---------- */

/** Lower case, apostrophes unified, ё → е: «Кам’янське» and «кам'ян» match. */
export function searchKey(text: string): string {
  return text
    .toLocaleLowerCase("uk")
    .replace(/['’ʼ`]/g, "'")
    .replaceAll("ё", "е")
    .trim();
}

/** Cities whose name or region name contains the query (in directory order). */
export function searchCities(query: string): City[] {
  const q = searchKey(query);
  if (q === "") return [...CITIES];
  return CITIES.filter(
    (city) =>
      searchKey(city.name).includes(q) ||
      searchKey(REGION_BY_KEY.get(city.regionKey)?.name ?? "").includes(q),
  );
}

/* ---------- The buyer's choice: all of Ukraine, a region or a city ---------- */

export type CitySelection =
  | { kind: "all" }
  | { kind: "region"; key: string }
  | { kind: "city"; key: string };

export const ALL_UKRAINE: CitySelection = { kind: "all" };

/** "all", "region:lvivska", "city:lviv" — the stored form. */
export function selectionToString(selection: CitySelection): string {
  return selection.kind === "all"
    ? "all"
    : `${selection.kind}:${selection.key}`;
}

/** Anything unknown (old value, removed key) → all of Ukraine. */
export function parseSelection(raw: string | null): CitySelection {
  if (raw === null) return ALL_UKRAINE;
  const [kind, key = ""] = raw.split(":");
  if (kind === "city" && CITY_BY_KEY.has(key)) return { kind, key };
  if (kind === "region" && REGION_BY_KEY.has(key)) return { kind, key };
  return ALL_UKRAINE;
}

export function sameSelection(a: CitySelection, b: CitySelection): boolean {
  return selectionToString(a) === selectionToString(b);
}

/** The city keys the choice covers: a city → itself, a region → all its cities, all → none. */
export function selectionCityKeys(selection: CitySelection): string[] {
  if (selection.kind === "city") return [selection.key];
  if (selection.kind === "region") {
    return citiesOf(selection.key).map((city) => city.key);
  }
  return [];
}

/** The header button: «Львів», «Львівська обл.», «Уся Україна». */
export function selectionLabel(
  selection: CitySelection,
  allLabel: string,
): string {
  if (selection.kind === "city") {
    return CITY_BY_KEY.get(selection.key)?.name ?? allLabel;
  }
  if (selection.kind === "region") {
    return REGION_BY_KEY.get(selection.key)?.shortName ?? allLabel;
  }
  return allLabel;
}

/** «у Львові», «у Львівській обл.»; null for all of Ukraine. */
export function selectionIn(selection: CitySelection): string | null {
  if (selection.kind === "city")
    return CITY_BY_KEY.get(selection.key)?.in ?? null;
  if (selection.kind === "region") {
    return REGION_BY_KEY.get(selection.key)?.in ?? null;
  }
  return null;
}

/* ---------- Remembered in this browser (never in the URL) ---------- */

export const CITY_STORAGE_KEY = "fulla.city.v1";

const listeners = new Set<() => void>();

export function readCitySelection(
  storage: KeyValueStorage | undefined = browserStorage(),
): CitySelection {
  return parseSelection(safeGet(storage, CITY_STORAGE_KEY));
}

export function saveCitySelection(
  selection: CitySelection,
  storage: KeyValueStorage | undefined = browserStorage(),
): void {
  safeSet(storage, CITY_STORAGE_KEY, selectionToString(selection));
  listeners.forEach((listener) => listener());
}

/** The buyer's place, shared by the header, the catalogue and the feed; survives a reload. */
export function useCitySelection(): CitySelection {
  const raw = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      const onStorage = (event: StorageEvent) => {
        if (event.key === null || event.key === CITY_STORAGE_KEY) listener();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", onStorage);
      };
    },
    () => selectionToString(readCitySelection()),
    () => "all",
  );
  return parseSelection(raw);
}
