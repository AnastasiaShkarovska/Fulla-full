import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { brokenStorage, memoryStorage } from "../testStorage";
import { themeTexts } from "../messages";
import {
  applyTheme,
  chooseTheme,
  createThemeStore,
  readThemeChoice,
  resolveTheme,
  syncThemeFromServer,
  THEME_FADE_MS,
  THEME_STORAGE_KEY,
  type ThemeRoot,
  type ThemeServer,
} from "./theme";
import { themeAfterKey, ThemeSwitcherView } from "./ThemeSwitcher";

/** <html> as far as a theme touches it. */
function fakeRoot() {
  const attributes: Record<string, string> = {};
  const classes = new Set<string>();
  const root: ThemeRoot = {
    setAttribute: (name, value) => void (attributes[name] = value),
    style: { colorScheme: "" },
    classList: {
      add: (...names: string[]) => names.forEach((n) => classes.add(n)),
      remove: (...names: string[]) => names.forEach((n) => classes.delete(n)),
    },
  };
  return { root, attributes, classes };
}

function fakeServer(theme = "auto"): ThemeServer & {
  patch: ReturnType<typeof vi.fn>;
} {
  return {
    get: vi.fn(() => Promise.resolve({ theme: theme as "auto" })),
    patch: vi.fn((body) =>
      Promise.resolve({ theme: body.theme ?? (theme as "auto") }),
    ),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('resolveTheme: "auto" («Світла») is always light', () => {
  it("auto → light; dark and «Для очей» are themselves", () => {
    expect(resolveTheme("auto")).toBe("light");
    expect(resolveTheme("dark")).toBe("dark");
    expect(resolveTheme("eye")).toBe("eye");
  });
});

describe("applyTheme: data-theme and color-scheme on <html>", () => {
  it("dark → color-scheme dark; light and «Для очей» → light", () => {
    const { root, attributes } = fakeRoot();
    applyTheme(root, "dark");
    expect(attributes["data-theme"]).toBe("dark");
    expect(root.style.colorScheme).toBe("dark");
    applyTheme(root, "eye");
    expect(attributes["data-theme"]).toBe("eye");
    expect(root.style.colorScheme).toBe("light");
    applyTheme(root, "light");
    expect(attributes["data-theme"]).toBe("light");
    expect(root.style.colorScheme).toBe("light");
  });
});

describe("the store: localStorage «fulla-theme»", () => {
  it("auto by default and for an unknown or unreadable value", () => {
    expect(readThemeChoice(memoryStorage())).toBe("auto");
    const odd = memoryStorage();
    odd.setItem(THEME_STORAGE_KEY, "pink");
    expect(readThemeChoice(odd)).toBe("auto");
    expect(readThemeChoice(brokenStorage())).toBe("auto");
  });

  it('the old «Світла» is migrated: a stored light is read as "auto" and rewritten', () => {
    const storage = memoryStorage();
    storage.setItem(THEME_STORAGE_KEY, "light");
    expect(readThemeChoice(storage)).toBe("auto");
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe("auto");
    // …and painted light.
    const { root, attributes } = fakeRoot();
    storage.setItem(THEME_STORAGE_KEY, "light");
    createThemeStore(storage, () => root).paintNow();
    expect(attributes["data-theme"]).toBe("light");
  });

  it("light is not a choice any more", () => {
    const store = createThemeStore(memoryStorage(), () => null);
    store.set("eye");
    store.set("light" as "dark");
    expect(store.get()).toBe("eye");
  });

  it("a choice is saved, painted at once and told to the switchers", () => {
    vi.useFakeTimers();
    const storage = memoryStorage();
    const { root, attributes, classes } = fakeRoot();
    const store = createThemeStore(storage, () => root);
    const listener = vi.fn();
    store.subscribe(listener);

    store.set("eye");
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe("eye");
    expect(attributes["data-theme"]).toBe("eye");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.get()).toBe("eye");
    // The 0.2 s cross-fade class, only around the switch.
    expect(classes.has("theme-changing")).toBe(true);
    vi.advanceTimersByTime(THEME_FADE_MS);
    expect(classes.has("theme-changing")).toBe(false);

    // Read back by the next page load.
    expect(createThemeStore(storage, () => root).get()).toBe("eye");
  });

  it('"auto" paints light even when the system is dark (matchMedia dark = true)', () => {
    const matchMedia = vi.fn(() => ({ matches: true }));
    vi.stubGlobal("window", { matchMedia });
    try {
      const storage = memoryStorage();
      const { root, attributes } = fakeRoot();
      // Nothing stored (a new visitor) and "auto" stored: both light.
      createThemeStore(storage, () => root).paintNow();
      expect(attributes["data-theme"]).toBe("light");
      expect(root.style.colorScheme).toBe("light");
      storage.setItem(THEME_STORAGE_KEY, "auto");
      const store = createThemeStore(storage, () => root);
      store.paintNow();
      expect(attributes["data-theme"]).toBe("light");
      store.set("dark");
      expect(attributes["data-theme"]).toBe("dark");
      store.set("auto");
      expect(attributes["data-theme"]).toBe("light");
      // The system's dark mode is not even asked.
      expect(matchMedia).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("the first paint has no cross-fade", () => {
    const { root, classes } = fakeRoot();
    createThemeStore(memoryStorage(), () => root).paintNow();
    expect(classes.size).toBe(0);
  });

  it("an unknown value is ignored", () => {
    const store = createThemeStore(memoryStorage(), () => null);
    store.set("neon" as "dark");
    expect(store.get()).toBe("auto");
  });
});

describe("the account: GET / PATCH /api/me/settings", () => {
  it('a light from the server is "auto"', async () => {
    const storage = memoryStorage();
    storage.setItem(THEME_STORAGE_KEY, "dark");
    const store = createThemeStore(storage, () => null);
    await syncThemeFromServer(store, fakeServer("light"));
    expect(store.get()).toBe("auto");
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe("auto");
  });

  it("a logged-in buyer's choice is sent to the server", async () => {
    const store = createThemeStore(memoryStorage(), () => null);
    const server = fakeServer();
    await chooseTheme("dark", true, store, server);
    expect(store.get()).toBe("dark");
    expect(server.patch).toHaveBeenCalledWith({ theme: "dark" });
  });

  it("a guest's stays in this browser only", async () => {
    const storage = memoryStorage();
    const store = createThemeStore(storage, () => null);
    const server = fakeServer();
    await chooseTheme("eye", false, store, server);
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe("eye");
    expect(server.patch).not.toHaveBeenCalled();
  });

  it("a failed send keeps the choice here, without an error", async () => {
    const store = createThemeStore(memoryStorage(), () => null);
    const server = fakeServer();
    server.patch.mockRejectedValueOnce(new Error("offline"));
    await expect(chooseTheme("eye", true, store, server)).resolves.toBe(
      undefined,
    );
    expect(store.get()).toBe("eye");
  });

  it("after login the account's theme replaces the browser's", async () => {
    const storage = memoryStorage();
    storage.setItem(THEME_STORAGE_KEY, "eye");
    const { root, attributes } = fakeRoot();
    const store = createThemeStore(storage, () => root);
    await syncThemeFromServer(store, fakeServer("dark"));
    expect(store.get()).toBe("dark");
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(attributes["data-theme"]).toBe("dark");
  });
});

describe("index.html: the theme before the first paint (no flash)", () => {
  const html = readFileSync(
    decodeURIComponent(
      new URL("../../../index.html", import.meta.url).pathname,
    ),
    "utf8",
  );
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";

  function run(stored: string | null | "throws", systemDark: boolean) {
    const attributes: Record<string, string> = {};
    const documentElement = {
      setAttribute: (name: string, value: string) =>
        void (attributes[name] = value),
      style: { colorScheme: "" },
    };
    const localStorage = {
      getItem: () => {
        if (stored === "throws") throw new Error("blocked");
        return stored;
      },
    };
    const window = { matchMedia: () => ({ matches: systemDark }) };
    new Function("document", "localStorage", "window", script)(
      { documentElement },
      localStorage,
      window,
    );
    return {
      theme: attributes["data-theme"],
      scheme: documentElement.style.colorScheme,
    };
  }

  it("runs inline in <head>, before the app's module and its CSS", () => {
    expect(script).toContain('"fulla-theme"');
    expect(html.indexOf("<script>")).toBeLessThan(html.indexOf("</head>"));
    expect(html.indexOf("<script>")).toBeLessThan(
      html.indexOf('<script type="module"'),
    );
  });

  it("takes the stored theme", () => {
    expect(run("eye", true)).toEqual({ theme: "eye", scheme: "light" });
    expect(run("dark", false)).toEqual({ theme: "dark", scheme: "dark" });
  });

  it('"auto", the old "light", nothing stored or blocked storage → light, even with a dark system', () => {
    for (const stored of ["auto", "light", null, "throws"] as const) {
      for (const systemDark of [true, false]) {
        expect(run(stored, systemDark)).toEqual({
          theme: "light",
          scheme: "light",
        });
      }
    }
    expect(script).not.toContain("prefers-color-scheme");
  });
});

describe("«Тема сайту»: the switcher", () => {
  it('is a radio group of three: «Світла» ("auto", a sun), «Темна», «Для очей»', () => {
    const html = renderToString(
      <ThemeSwitcherView value="dark" onChange={() => undefined} />,
    );
    expect(html).toContain('role="radiogroup"');
    expect(html.match(/role="radio"/g)).toHaveLength(3);
    expect(html).not.toContain('data-theme-choice="light"');
    expect(html).not.toContain(">Авто<");
    expect(html).toMatch(/data-theme-choice="auto"[^>]*>[\s\S]*?>Світла</);
    for (const label of Object.values(themeTexts.choices)) {
      expect(html).toContain(label);
    }
    expect(html).toContain(themeTexts.title);
    expect(html).not.toContain("як у системі телефона чи ноутбука");
    expect(html).toMatch(
      /aria-checked="true" tabindex="0"[^>]*data-theme-choice="dark"/,
    );
    expect(html.match(/tabindex="-1"/g)).toHaveLength(2);
    expect(html).not.toContain("aria-describedby");
    expect(html).not.toContain("aria-description=");
    expect(themeTexts.choices.auto).toBe("Світла");
  });

  it("the arrow keys choose the previous / next theme, wrapping; Home / End the ends", () => {
    expect(themeAfterKey("auto", "ArrowRight")).toBe("dark");
    expect(themeAfterKey("dark", "ArrowDown")).toBe("eye");
    expect(themeAfterKey("eye", "ArrowRight")).toBe("auto");
    expect(themeAfterKey("auto", "ArrowLeft")).toBe("eye");
    expect(themeAfterKey("dark", "ArrowUp")).toBe("auto");
    expect(themeAfterKey("dark", "Home")).toBe("auto");
    expect(themeAfterKey("dark", "End")).toBe("eye");
    expect(themeAfterKey("dark", "Enter")).toBeNull();
    expect(themeAfterKey("dark", "a")).toBeNull();
  });
});
