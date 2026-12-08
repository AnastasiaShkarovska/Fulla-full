import { useQueries } from "@tanstack/react-query";
import type { NpCity } from "../../api/types";
import { searchCities } from "./npApi";

/**
 * «Популярні міста» at the top of the empty city list. Only the names live here: each city's
 * ref comes from the Nova Poshta search (the same request and cache as typing the name).
 */
export const POPULAR_CITY_NAMES = [
  "Київ",
  "Львів",
  "Одеса",
  "Дніпро",
  "Харків",
  "Запоріжжя",
  "Вінниця",
  "Івано-Франківськ",
  "Тернопіль",
  "Ужгород",
  "Чернівці",
  "Луцьк",
  "Рівне",
  "Житомир",
  "Полтава",
  "Черкаси",
  "Хмельницький",
  "Біла Церква",
  "Миколаїв",
  "Суми",
] as const;

/** The query of one city search: shared by typing and the popular list. */
export const npCitiesQuery = (q: string) => ({
  queryKey: ["np-cities", q] as const,
  queryFn: () => searchCities(q),
});

const lower = (text: string) => text.toLocaleLowerCase("uk");

/**
 * The city called exactly `name` among the search results; of several (a village of the same
 * name), the one whose region carries the name («Миколаїв» of «Миколаївська»), else the first.
 */
export function popularCityOf(
  name: string,
  found: readonly NpCity[],
): NpCity | undefined {
  const same = found.filter((city) => lower(city.name) === lower(name));
  const stem = lower(name).slice(0, 4);
  return same.find((city) => lower(city.area).startsWith(stem)) ?? same[0];
}

/**
 * The popular cities in their order, asked once and kept for the session (only when the list
 * is first opened: `enabled`). The ones the search does not know are left out.
 */
export function usePopularCities(enabled: boolean): {
  cities: NpCity[];
  status: "ready" | "loading" | "error";
  mock: boolean;
  retry: () => void;
} {
  const results = useQueries({
    queries: POPULAR_CITY_NAMES.map((name) => ({
      ...npCitiesQuery(name),
      enabled,
      staleTime: Infinity,
      gcTime: Infinity,
    })),
  });
  const cities: NpCity[] = [];
  results.forEach((result, index) => {
    const city = result.data
      ? popularCityOf(POPULAR_CITY_NAMES[index] ?? "", result.data.items)
      : undefined;
    if (city !== undefined) cities.push(city);
  });
  const status =
    cities.length > 0
      ? "ready"
      : results.some((result) => result.isError) &&
          results.every((result) => !result.isFetching)
        ? "error"
        : results.every((result) => result.isSuccess)
          ? "ready"
          : "loading";
  return {
    cities,
    status,
    mock: results.some((result) => result.data?.mock === true),
    retry: () => {
      for (const result of results) {
        if (result.isError) void result.refetch();
      }
    },
  };
}
