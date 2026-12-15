import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { ApiError } from "../../api/client";
import * as uk from "../messages.uk";
import * as en from "../messages.en";
import {
  blockingEntry,
  blockingState,
  createLoadingGate,
  HEDGEHOG_DELAY_MS,
  HEDGEHOG_MIN_SHOW_MS,
  isBlockingError,
  setBlocking,
} from "./blockingLoad";
import {
  focusOnMount,
  HEDGEHOG_PHRASE_MS,
  hedgehogKeyDown,
  HedgehogScreen,
  HedgehogScreenView,
  startPhraseCycle,
  watchConnection,
} from "./HedgehogScreen";
import { AppErrorBoundary, reloadPage } from "./HedgehogGate";

const t = uk.hedgehogScreenTexts;

type AnyProps = Record<string, unknown> & { children?: ReactNode };

/** All elements of a tree, depth first. */
function elements(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<AnyProps>(node)) return [];
  return [node, ...elements(node.props.children)];
}

describe("the hedgehog's loading screen: not before 2 s, then at least 600 ms", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("a load shorter than 2 s never shows it", () => {
    const onChange = vi.fn();
    const gate = createLoadingGate({ onChange });
    gate.setBusy(true);
    vi.advanceTimersByTime(HEDGEHOG_DELAY_MS - 1);
    gate.setBusy(false);
    vi.advanceTimersByTime(5000);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("a longer load shows it at 2 s; done soon after, it still stays 600 ms in all", () => {
    expect(HEDGEHOG_DELAY_MS).toBe(2000);
    expect(HEDGEHOG_MIN_SHOW_MS).toBe(600);
    const onChange = vi.fn();
    const gate = createLoadingGate({ onChange });
    gate.setBusy(true);
    vi.advanceTimersByTime(1999);
    expect(onChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onChange).toHaveBeenLastCalledWith(true);
    // The data came 100 ms later: the screen holds on until 600 ms have passed.
    vi.advanceTimersByTime(100);
    gate.setBusy(false);
    vi.advanceTimersByTime(499);
    expect(onChange).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it("shown long enough already: it goes the moment the data is in", () => {
    const onChange = vi.fn();
    const gate = createLoadingGate({ onChange });
    gate.setBusy(true);
    vi.advanceTimersByTime(HEDGEHOG_DELAY_MS + 1000);
    gate.setBusy(false);
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it("the phrases change every 2.5 s, round and round", () => {
    const seen: number[] = [];
    const stop = startPhraseCycle((index) => seen.push(index));
    vi.advanceTimersByTime(HEDGEHOG_PHRASE_MS * t.phrases.length);
    expect(HEDGEHOG_PHRASE_MS).toBe(2500);
    expect(seen).toEqual([1, 2, 3, 4, 0]);
    stop();
    vi.advanceTimersByTime(HEDGEHOG_PHRASE_MS * 3);
    expect(seen).toHaveLength(5);
  });
});

describe("the loading screen", () => {
  it("a polite status, busy; the phrase, «Зачекай секунду…», three dots; no way to close it", () => {
    const html = renderToString(
      <HedgehogScreenView kind="loading" phrase={2} />,
    );
    expect(html).toMatch(/role="status" aria-live="polite" aria-busy="true"/);
    expect(html).toContain(t.phrases[2]);
    expect(html).toContain(t.loadingText);
    expect(html.match(/_dot_/g)).toHaveLength(3);
    expect(html).toMatch(/<img[^>]*hedgehog-avatar/);
    expect(html).not.toContain("<button");
    expect(html).not.toContain("×");
  });

  it("all the texts, in both languages", () => {
    expect(t.phrases).toEqual([
      "Їжачок приміряє ще кілька образів…",
      "Розгладжуємо складочки…",
      "Шукаємо твій розмір серед голочок…",
      "Їжачок біжить на склад, тримайся!",
      "Підбираємо, що пасуватиме саме тобі…",
    ]);
    expect(t.loadingText).toBe("Зачекай секунду, зараз усе буде");
    expect(t.errorTitle).toBe("Ой, їжачок заплутався в нитках");
    expect(t.offlineTitle).toBe("Їжачок не бачить інтернету");
    expect(t.retry).toBe("Спробувати ще");
    expect(en.hedgehogScreenTexts.phrases).toHaveLength(t.phrases.length);
  });
});

describe("the error screen", () => {
  it("an alert dialog with «Ой, їжачок заплутався в нитках» and the cherry «Спробувати ще», which asks again", () => {
    const onRetry = vi.fn();
    const html = renderToString(
      <HedgehogScreenView kind="error" onRetry={onRetry} />,
    );
    expect(html).toMatch(/role="alertdialog" aria-modal="true"/);
    expect(html).toContain(t.errorTitle);
    expect(html).toContain(t.errorText);
    // One control only: no «×».
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).not.toContain("×");
    const button = elements(
      HedgehogScreenView({ kind: "error", onRetry }),
    ).find((element) => element.type === "button");
    (button?.props.onClick as () => void)();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("the focus goes to «Спробувати ще» and stays there; Esc closes nothing", () => {
    const focus = vi.fn();
    focusOnMount({ focus });
    expect(focus).toHaveBeenCalledTimes(1);

    const button = { focus: vi.fn() };
    const esc = { key: "Escape", preventDefault: vi.fn() };
    hedgehogKeyDown(esc, button);
    expect(esc.preventDefault).toHaveBeenCalled();
    expect(button.focus).not.toHaveBeenCalled();
    const tab = { key: "Tab", preventDefault: vi.fn() };
    hedgehogKeyDown(tab, button);
    expect(tab.preventDefault).toHaveBeenCalled();
    expect(button.focus).toHaveBeenCalledTimes(1);
    // The view has no handler that could close it: only onKeyDown for the trap.
    const html = renderToString(<HedgehogScreen kind="error" />);
    expect(html).toContain(t.errorTitle);
  });

  it("offline: «Їжачок не бачить інтернету»; back online, it asks again by itself", () => {
    const html = renderToString(<HedgehogScreenView kind="offline" />);
    expect(html).toContain(t.offlineTitle);
    // The apostrophe of «з'єднання» comes HTML-escaped.
    expect(html).toContain(t.offlineText.replace("'", "&#x27;"));
    expect(html).toContain(t.retry);

    const target = new EventTarget();
    const onOnline = vi.fn();
    const onOffline = vi.fn();
    const stop = watchConnection(target, onOnline, onOffline);
    target.dispatchEvent(new Event("offline"));
    expect(onOffline).toHaveBeenCalledTimes(1);
    target.dispatchEvent(new Event("online"));
    expect(onOnline).toHaveBeenCalledTimes(1);
    stop();
    target.dispatchEvent(new Event("online"));
    expect(onOnline).toHaveBeenCalledTimes(1);
  });
});

describe("AppErrorBoundary: a crash shows the hedgehog's error screen", () => {
  it("catches the error and renders the error screen; «Спробувати ще» reloads the page", () => {
    expect(
      AppErrorBoundary.getDerivedStateFromError(new Error("boom")),
    ).toEqual({ error: new Error("boom") });
    const boundary = new AppErrorBoundary({ children: "page" });
    expect(boundary.render()).toBe("page");
    boundary.state = { error: new Error("boom") };
    const screen = boundary.render() as ReactElement<AnyProps>;
    expect(screen.type).toBe(HedgehogScreen);
    expect(screen.props.kind).toBe("error");
    expect(screen.props.onRetry).toBe(reloadPage);
    expect(renderToString(screen)).toContain(t.errorTitle);
  });
});

describe("which loads cover the page", () => {
  const query = (over: Record<string, unknown>) => ({
    data: undefined,
    isPending: false,
    fetchStatus: "idle" as const,
    isError: false,
    error: null,
    refetch: vi.fn(),
    ...over,
  });

  it("only the first load (no data yet), never a background refetch or a disabled query", () => {
    expect(
      blockingEntry(query({ isPending: true, fetchStatus: "fetching" }))
        .loading,
    ).toBe(true);
    expect(
      blockingEntry(query({ data: [], fetchStatus: "fetching" })).loading,
    ).toBe(false);
    expect(blockingEntry(query({ isPending: true })).loading).toBe(false);
  });

  it("only a network or server failure: never a 4xx (forms, 401, 404) or a failed refetch with data", () => {
    expect(isBlockingError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isBlockingError(new ApiError(503, "SERVICE_UNAVAILABLE"))).toBe(
      true,
    );
    expect(isBlockingError(new ApiError(502, "SERVICE_UNAVAILABLE"))).toBe(
      true,
    );
    for (const status of [400, 401, 403, 404, 409])
      expect(isBlockingError(new ApiError(status, "NOT_FOUND"))).toBe(false);
    const abort = new Error("aborted");
    abort.name = "AbortError";
    expect(isBlockingError(abort)).toBe(false);
    const failed = new ApiError(500, "SERVICE_UNAVAILABLE");
    expect(blockingEntry(query({ isError: true, error: failed })).error).toBe(
      failed,
    );
    expect(
      blockingEntry(query({ data: [], isError: true, error: failed })).error,
    ).toBeNull();
  });

  it("«Спробувати ще» asks again every failed main query", () => {
    const refetch = vi.fn();
    const remove = setBlocking("a", {
      loading: false,
      error: new TypeError("Failed to fetch"),
      refetch,
    });
    const removeOk = setBlocking("b", {
      loading: false,
      error: null,
      refetch: vi.fn(),
    });
    expect(blockingState().error).toBeInstanceOf(TypeError);
    blockingState().retry();
    expect(refetch).toHaveBeenCalledTimes(1);
    remove();
    removeOk();
    expect(blockingState()).toMatchObject({ loading: false, error: null });
  });
});

describe("the look", () => {
  const css = readFileSync(
    "src/shared/HedgehogScreen/HedgehogScreen.module.css",
    "utf8",
  );
  const tokens = readFileSync("src/shared/tokens.css", "utf8");

  it("the whole screen over everything, on the warm cream; only tokens", () => {
    expect(css).toMatch(
      /\.screen \{[^}]*position: fixed;[^}]*inset: 0;[^}]*z-index: var\(--z-hedgehog-screen\);[^}]*background-color: var\(--hedgehog-screen-bg\);/,
    );
    expect(tokens).toContain("--hedgehog-screen-bg: var(--hero-hedgehog-bg);");
    expect(tokens).toContain("--hero-hedgehog-bg: #f2e9d8;");
    expect(tokens).toContain("--hedgehog-screen-dot: var(--color-sage);");
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(/i);
    expect(css).toMatch(
      /\.retry[^{]*\{[^}]*background-color: var\(--hero-cta-background\);/,
    );
  });

  it("reduced motion: no fade, the dots stand still", () => {
    const reduced = css.slice(css.indexOf("prefers-reduced-motion"));
    expect(reduced).toMatch(/\.phrase,\s*\.dot \{\s*animation: none;/);
  });
});
