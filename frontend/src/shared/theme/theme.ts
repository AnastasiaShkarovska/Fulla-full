/**
 * «Тема сайту»: auto | light | dark | eye.
 *
 * - The page's colours come from data-theme on <html> (shared/themes.css): light, dark or eye.
 * - «Авто» (the default) follows the system: prefers-color-scheme dark → dark, else light, and
 *   it follows a change of the system theme while the page is open.
 * - The choice is kept in localStorage (THEME_STORAGE_KEY). index.html reads the same key in a
 *   tiny inline script before the CSS, so the first paint already has the right colours.
 * - A logged-in buyer's choice is also on the server (GET / PATCH /api/me/settings): after
 *   login the account's value wins (useThemeSync), a change is sent there too.
 */
import { useEffect, useSyncExternalStore } from "react";
import { apiGet, apiPatch } from "../../api/client";
import { useSession } from "../session";
import {
  browserStorage,
  safeGet,
  safeSet,
  type KeyValueStorage,
} from "../storage";

export const THEME_CHOICES = ["auto", "light", "dark", "eye"] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];
/** What data-theme on <html> can be. */
export type ResolvedTheme = Exclude<ThemeChoice, "auto">;

export const THEME_STORAGE_KEY = "fulla-theme";
export const DARK_QUERY = "(prefers-color-scheme: dark)";
export const DEFAULT_THEME: ThemeChoice = "auto";

export function isThemeChoice(value: unknown): value is ThemeChoice {
  return (
    typeof value === "string" &&
    (THEME_CHOICES as readonly string[]).includes(value)
  );
}

/** auto → by the system; the other choices are themselves. */
export function resolveTheme(
  choice: ThemeChoice,
  systemDark: boolean,
): ResolvedTheme {
  if (choice !== "auto") return choice;
  return systemDark ? "dark" : "light";
}

/** The stored choice; anything unknown (or nothing) is «Авто». */
export function readThemeChoice(
  storage: KeyValueStorage | undefined = browserStorage(),
): ThemeChoice {
  const stored = safeGet(storage, THEME_STORAGE_KEY);
  return isThemeChoice(stored) ? stored : DEFAULT_THEME;
}

/** The bits of <html> a theme changes (an object in the tests). */
export interface ThemeRoot {
  setAttribute(name: string, value: string): void;
  style: { colorScheme: string };
  classList?: Pick<DOMTokenList, "add" | "remove">;
}

/** How long html.theme-changing stays (themes.css: the 0.2 s cross-fade, plus a margin). */
export const THEME_FADE_MS = 250;

/** data-theme and color-scheme (scrollbars, native fields) on <html>. */
export function applyTheme(root: ThemeRoot, theme: ResolvedTheme): void {
  root.setAttribute("data-theme", theme);
  root.style.colorScheme = theme === "dark" ? "dark" : "light";
}

/** The system's dark-mode media query, or null where there is none (tests, old browsers). */
function systemQuery(): MediaQueryList | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function")
    return null;
  return window.matchMedia(DARK_QUERY);
}

/**
 * The choice of this browser, shared by every switcher on the page. `set` stores it and
 * repaints at once; listeners (the switchers) re-render.
 */
export function createThemeStore(
  storage: KeyValueStorage | undefined = browserStorage(),
  root: () => ThemeRoot | null = () =>
    typeof document === "undefined" ? null : document.documentElement,
  systemDark: () => boolean = () => systemQuery()?.matches === true,
) {
  let choice = readThemeChoice(storage);
  const listeners = new Set<() => void>();
  let fadeTimer: ReturnType<typeof setTimeout> | undefined;
  const paint = (fade = false) => {
    const html = root();
    if (html === null) return;
    if (fade && html.classList !== undefined) {
      // Only around a switch, so hovers elsewhere keep their own timing.
      const classes = html.classList;
      classes.add("theme-changing");
      clearTimeout(fadeTimer);
      fadeTimer = setTimeout(
        () => classes.remove("theme-changing"),
        THEME_FADE_MS,
      );
    }
    applyTheme(html, resolveTheme(choice, systemDark()));
  };
  return {
    get: (): ThemeChoice => choice,
    set(next: ThemeChoice): void {
      if (!isThemeChoice(next)) return;
      choice = next;
      safeSet(storage, THEME_STORAGE_KEY, next);
      paint(true);
      listeners.forEach((listener) => listener());
    },
    /** Repaint: the system theme changed (matters for «Авто» only). */
    repaint: () => paint(true),
    /** The first paint without the fade (index.html has usually done it already). */
    paintNow: () => paint(false),
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export type ThemeStore = ReturnType<typeof createThemeStore>;

export const themeStore: ThemeStore = createThemeStore();

/** The current choice; re-renders when it changes. */
export function useThemeChoice(store: ThemeStore = themeStore): ThemeChoice {
  return useSyncExternalStore(store.subscribe, store.get, () => DEFAULT_THEME);
}

/* ---------- The account (GET / PATCH /api/me/settings) ---------- */

export const SETTINGS_PATH = "/api/me/settings";

export interface BuyerSettings {
  theme: ThemeChoice;
}

export interface ThemeServer {
  get(): Promise<BuyerSettings>;
  patch(body: Partial<BuyerSettings>): Promise<BuyerSettings>;
}

export const themeServer: ThemeServer = {
  get: () => apiGet<BuyerSettings>(SETTINGS_PATH),
  patch: (body) => apiPatch<BuyerSettings>(SETTINGS_PATH, body),
};

/** After login (and on every visit with a BUYER session): the account's theme wins. */
export async function syncThemeFromServer(
  store: ThemeStore = themeStore,
  server: ThemeServer = themeServer,
): Promise<void> {
  const saved = await server.get();
  if (isThemeChoice(saved.theme)) store.set(saved.theme);
}

/**
 * A click on the switcher: here at once, then on the account when logged in. A failed send
 * keeps the choice in this browser (the theme is never worth an error message).
 */
export async function chooseTheme(
  next: ThemeChoice,
  loggedIn: boolean,
  store: ThemeStore = themeStore,
  server: ThemeServer = themeServer,
): Promise<void> {
  store.set(next);
  if (!loggedIn) return;
  try {
    await server.patch({ theme: next });
  } catch {
    // Stays in localStorage; the next change sends it again.
  }
}

/**
 * Rendered once (Layout): repaints on a change of the system theme («Авто»), and with a BUYER
 * session takes the account's theme.
 */
export function useThemeSync(store: ThemeStore = themeStore): void {
  useEffect(() => {
    store.paintNow();
    const query = systemQuery();
    if (query === null) return;
    const onChange = () => store.repaint();
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [store]);
  const isBuyer = useSession().data?.accountType === "BUYER";
  useEffect(() => {
    if (isBuyer) void syncThemeFromServer(store).catch(() => undefined);
  }, [isBuyer, store]);
}
