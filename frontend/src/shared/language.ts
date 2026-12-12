/**
 * The UA / EN choice of the buyer header, remembered in localStorage. shared/messages.ts reads
 * it once when the app loads and gives every page the Ukrainian or the English texts; changing
 * it reloads the page (switchLanguage). index.html sets <html lang> from the same key before
 * anything is drawn.
 */
export const LANGUAGES = ["UA", "EN"] as const;
export type Language = (typeof LANGUAGES)[number];

export const LANGUAGE_STORAGE_KEY = "fulla.language.v1";

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

function defaultStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    // Access can throw in private mode or with blocked site data.
    return undefined;
  }
}

export function isLanguage(value: unknown): value is Language {
  return LANGUAGES.some((language) => language === value);
}

/** The saved language, or UA when nothing valid is stored or storage is unavailable. */
export function readLanguage(storage = defaultStorage()): Language {
  try {
    const saved = storage?.getItem(LANGUAGE_STORAGE_KEY);
    return isLanguage(saved) ? saved : "UA";
  } catch {
    return "UA";
  }
}

/** The value of <html lang>: «uk» or «en». */
export function htmlLang(language: Language): "uk" | "en" {
  return language === "EN" ? "en" : "uk";
}

/** The locale of Intl (prices, dates): «uk-UA» or «en-GB». */
export function intlLocale(language: Language): "uk-UA" | "en-GB" {
  return language === "EN" ? "en-GB" : "uk-UA";
}

/** Saves the choice and reloads the same URL, so every text is in the new language. */
export function switchLanguage(
  language: Language,
  storage = defaultStorage(),
  reload: () => void = () => globalThis.location?.reload(),
): void {
  saveLanguage(language, storage);
  if (typeof document !== "undefined") {
    document.documentElement.lang = htmlLang(language);
  }
  reload();
}

export function saveLanguage(
  language: Language,
  storage = defaultStorage(),
): void {
  try {
    storage?.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Not saving is fine: the choice simply is not remembered.
  }
}
