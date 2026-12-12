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

describe("resolveTheme: «Авто» follows the system", () => {
  it("auto → dark with a dark system, light otherwise", () => {
    expect(resolveTheme("auto", true)).toBe("dark");
    expect(resolveTheme("auto", false)).toBe("light");
  });

  it("a chosen theme ignores the system", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("eye", true)).toBe("eye");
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

  it("a choice is saved, painted at once and told to the switchers", () => {
    vi.useFakeTimers();
    const storage = memoryStorage();
    const { root, attributes, classes } = fakeRoot();
    const store = createThemeStore(
      storage,
      () => root,
      () => false,
    );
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

  it("«Авто» follows a change of the system theme live", () => {
    let systemDark = false;
    const { root, attributes } = fakeRoot();
    const store = createThemeStore(
      memoryStorage(),
      () => root,
      () => systemDark,
    );
    store.paintNow();
    expect(attributes["data-theme"]).toBe("light");
    systemDark = true;
    store.repaint();
    expect(attributes["data-theme"]).toBe("dark");

    // A chosen theme does not.
    store.set("light");
    store.repaint();
    expect(attributes["data-theme"]).toBe("light");
  });

  it("the first paint has no cross-fade", () => {
    const { root, classes } = fakeRoot();
    createThemeStore(
      memoryStorage(),
      () => root,
      () => true,
    ).paintNow();
    expect(classes.size).toBe(0);
  });

  it("an unknown value is ignored", () => {
    const store = createThemeStore(memoryStorage(), () => null);
    store.set("neon" as "dark");
    expect(store.get()).toBe("auto");
  });
});

describe("the account: GET / PATCH /api/me/settings", () => {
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
    await expect(chooseTheme("light", true, store, server)).resolves.toBe(
      undefined,
    );
    expect(store.get()).toBe("light");
  });

  it("after login the account's theme replaces the browser's", async () => {
    const storage = memoryStorage();
    storage.setItem(THEME_STORAGE_KEY, "light");
    const { root, attributes } = fakeRoot();
    const store = createThemeStore(
      storage,
      () => root,
      () => false,
    );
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
    expect(run("light", true)).toEqual({ theme: "light", scheme: "light" });
  });

  it("«Авто», nothing stored or blocked storage → the system", () => {
    expect(run("auto", true)).toEqual({ theme: "dark", scheme: "dark" });
    expect(run(null, false)).toEqual({ theme: "light", scheme: "light" });
    expect(run("throws", true)).toEqual({ theme: "dark", scheme: "dark" });
  });
});

describe("«Тема сайту»: the switcher", () => {
  it("is a radio group of four with the hint, the chosen one checked and focusable", () => {
    const html = renderToString(
      <ThemeSwitcherView value="dark" onChange={() => undefined} />,
    );
    expect(html).toContain('role="radiogroup"');
    expect(html.match(/role="radio"/g)).toHaveLength(4);
    for (const label of Object.values(themeTexts.choices)) {
      expect(html).toContain(label);
    }
    expect(html).toContain(themeTexts.title);
    expect(html).toContain(themeTexts.hint);
    expect(html).toMatch(
      /aria-checked="true" tabindex="0"[^>]*data-theme-choice="dark"/,
    );
    expect(html.match(/tabindex="-1"/g)).toHaveLength(3);
    expect(html).toMatch(/aria-describedby="[^"]+"/);
  });

  it("the arrow keys choose the previous / next theme, wrapping; Home / End the ends", () => {
    expect(themeAfterKey("auto", "ArrowRight")).toBe("light");
    expect(themeAfterKey("light", "ArrowDown")).toBe("dark");
    expect(themeAfterKey("eye", "ArrowRight")).toBe("auto");
    expect(themeAfterKey("auto", "ArrowLeft")).toBe("eye");
    expect(themeAfterKey("dark", "ArrowUp")).toBe("light");
    expect(themeAfterKey("dark", "Home")).toBe("auto");
    expect(themeAfterKey("light", "End")).toBe("eye");
    expect(themeAfterKey("light", "Enter")).toBeNull();
    expect(themeAfterKey("light", "a")).toBeNull();
  });
});
