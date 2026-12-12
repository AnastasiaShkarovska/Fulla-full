import { intlLocale, readLanguage, type Language } from "./language";

/**
 * The language of this page load (UA / EN): read once, like shared/messages.ts, so a page never
 * mixes two languages. Changing it reloads the page (language.ts switchLanguage).
 */
export const APP_LANGUAGE: Language = readLanguage();

/** The Intl locale of this page load: «uk-UA» or «en-GB». */
export const APP_LOCALE = intlLocale(APP_LANGUAGE);

/**
 * A date (ISO text, ms or Date) in the page's language: «15 грудня 2026» / «15 December 2026»
 * with the default options. The one place dates are formatted for people.
 */
export function formatDate(
  value: string | number | Date,
  options: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "long",
    year: "numeric",
  },
  language: Language = APP_LANGUAGE,
): string {
  return new Intl.DateTimeFormat(intlLocale(language), options).format(
    new Date(value),
  );
}

/** A reusable formatter in the page's language (for lists that format many dates). */
export function dateFormat(
  options: Intl.DateTimeFormatOptions,
  language: Language = APP_LANGUAGE,
): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(intlLocale(language), options);
}
