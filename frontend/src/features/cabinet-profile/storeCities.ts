import { regionByKey, searchCities, type City } from "../../shared/cities";

/** At most this many store cities (the backend refuses more: 400 VALIDATION_FAILED). */
export const STORE_CITIES_MAX = 30;

/** How many suggestions the search shows at once. */
export const SUGGESTIONS_MAX = 8;

export interface CitySuggestion {
  key: string;
  /** «Львів, Львівська область». */
  label: string;
}

export function suggestionLabel(city: City): string {
  return `${city.name}, ${regionByKey(city.regionKey)?.name ?? ""}`;
}

/**
 * Suggestions for «Міста, де є ваші магазини або шоуруми»: cities matching the query by name or
 * region («льв» → Львів, Дрогобич…), the chosen ones left out; nothing for an empty query.
 */
export function storeCitySuggestions(
  query: string,
  selected: readonly string[],
): CitySuggestion[] {
  if (query.trim() === "") return [];
  const chosen = new Set(selected);
  return (
    searchCities(query)
      .filter((city) => !chosen.has(city.key))
      // A name that starts with the query comes before a region match.
      .sort(
        (a, b) =>
          Number(!startsWith(a.name, query)) -
          Number(!startsWith(b.name, query)),
      )
      .slice(0, SUGGESTIONS_MAX)
      .map((city) => ({ key: city.key, label: suggestionLabel(city) }))
  );
}

function startsWith(name: string, query: string): boolean {
  return name
    .toLocaleLowerCase("uk")
    .startsWith(query.trim().toLocaleLowerCase("uk"));
}

/** Adds a key once, never past the limit; removing keeps the order of the others. */
export function withCity(selected: readonly string[], key: string): string[] {
  if (selected.includes(key) || selected.length >= STORE_CITIES_MAX)
    return [...selected];
  return [...selected, key];
}

export function withoutCity(
  selected: readonly string[],
  key: string,
): string[] {
  return selected.filter((item) => item !== key);
}
