import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FeedCard } from "../../api/types";
import { BuyerHeaderView } from "../../shared/BuyerHeader";
import { memoryStorage } from "../../shared/testStorage";
import { CatalogPage } from "../catalog/CatalogPage";
import { FilterPanel } from "../catalog/FilterPanel";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { parseFilters } from "../catalog/catalog";
import {
  markOffered,
  markRestoreHintShown,
  OFFERED_FILTERS_KEY,
  RESTORE_HINT_SHOWN_KEY,
  restoreHintShown,
  SAVED_FILTERS_KEY,
  saveFilters,
  shouldOfferRestore,
} from "../catalog/filterState";
import { createCountdown } from "../catalog/countdown";
import {
  RestoreFiltersToastView,
  TOAST_FADE_MS,
  TOAST_MS,
} from "../catalog/RestoreFiltersToast";
import { FeedPage, feedQueryKey, UndoButton, UndoNotice } from "./FeedPage";
import { feedTexts } from "../../shared/messages";
import { NO_SCORES } from "./brandAffinity";
import { emptyProgress } from "./queue";
import {
  canUndo,
  deckAfterUndo,
  emptyUndoHistory,
  pushUndo,
  undoEntries,
  undoLast,
} from "./undo";

vi.mock("../../shared/reveal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../shared/reveal")>()),
  useReveal: () => () => undefined,
}));

// The deck order is drawn (shuffle.ts, brandAffinity.ts); a fixed Math.random keeps it the
// same in every run. The checks below don't depend on which cards come first.
beforeEach(() => {
  vi.spyOn(Math, "random").mockReturnValue(0.999999);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const card = (id: string, brandName: string, priceUah: number): FeedCard => ({
  id,
  name: `Товар ${id}`,
  brandName,
  priceUah,
  photoUrl: "https://img.example/x.jpg",
  productUrl: "https://brand.example/x",
});

const FEED = [
  card("m1", "MINT", 1200),
  card("g1", "Gunia", 900),
  card("m2", "Mint", 3400),
  card("b1", "Barricade", 2000),
];

function render(url: string, page: "feed" | "catalog" = "feed") {
  const client = new QueryClient();
  client.setQueryData(feedQueryKey, { items: FEED });
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        {page === "feed" ? <FeedPage /> : <CatalogPage />}
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The cards on the deck (the top one and the one under it), sorted. */
const shownCards = (html: string) =>
  [
    ...new Set([...html.matchAll(/Товар (\w+)/g)].map((match) => match[1])),
  ].sort();

describe("/feed with the catalogue filters", () => {
  it("shows only the cards that pass the filters", () => {
    expect(shownCards(render("/feed?brand=mint"))).toEqual(["m1", "m2"]);
    expect(shownCards(render("/feed?maxPrice=1000"))).toEqual(["g1"]);
    // Without filters: two cards of the whole feed on the deck (top + under).
    const shown = shownCards(render("/feed"));
    expect(shown).toHaveLength(2);
    expect(FEED.map((c) => c.id)).toEqual(expect.arrayContaining(shown));
  });

  it("«Фільтри · N» is over the card (shared/FiltersBar); the applied chips are in the panel, not on the screen", () => {
    const html = render("/feed?maxPrice=2500&brand=mint");
    // The row opens this page's drawer and shows the count: only «Фільтри · N», no quick chips.
    expect(html).toContain('id="filters-bar-toggle"');
    expect(html).toContain('aria-controls="feed-filters"');
    expect(html).toContain('data-filters-count="">2<');
    expect(html).not.toContain('aria-label="Ціна, вибрано"');
    expect(html).not.toContain('aria-label="Бренд, вибрано"');
    const bar = html.slice(html.indexOf("data-filters-bar"));
    expect(bar.slice(0, bar.indexOf("</div>"))).not.toMatch(
      />(Розмір|Колір|Ціна|Бренд)</,
    );
    // The panel is closed: no chips and no «Скинути все» around the card.
    expect(html).not.toContain('aria-label="Скинути фільтр: бренд MINT"');
    expect(html).not.toContain(">Скинути все<");
  });

  it("shows its own empty state when no unviewed card passes the filters", () => {
    const html = render("/feed?maxPrice=500&brand=mint");
    expect(html).toContain("За цими фільтрами нових карток немає");
    expect(html).not.toContain("Ви переглянули всі доступні речі");
    expect(html).toMatch(/<button[^>]*>Скинути фільтри<\/button>/);
    expect(html).toMatch(
      /<a[^>]*href="\/\?maxPrice=500&amp;brand=mint"[^>]*>Дивитися каталог<\/a>/,
    );
  });
});

describe("«Повернути фільтри»", () => {
  /** Saved filters in localStorage and a fresh browser session (sessionStorage). */
  function withSaved(query: string) {
    const storage = memoryStorage();
    storage.setItem(SAVED_FILTERS_KEY, query);
    vi.stubGlobal("localStorage", storage);
    const session = memoryStorage();
    vi.stubGlobal("sessionStorage", session);
    return { storage, session };
  }

  it("is offered on /feed and / opened without filters, never applied by itself", () => {
    withSaved("maxPrice=2500&brand=mint");
    for (const [url, page] of [
      ["/feed", "feed"],
      ["/", "catalog"],
    ] as const) {
      const html = render(url, page);
      expect(html).toContain("Повернути фільтри: MINT, Ціна: до 2500 грн");
      expect(html).not.toContain("Скинути фільтр:");
    }
    // Nothing applied: the deck is not limited to MINT under 2500 грн.
    const shown = shownCards(render("/feed"));
    expect(shown).toHaveLength(2);
    expect(shown.some((id) => id?.startsWith("m") !== true)).toBe(true);
  });

  it("is not offered when the URL already has filters or nothing is saved", () => {
    withSaved("maxPrice=2500");
    expect(render("/feed?brand=gunia")).not.toContain("Повернути фільтри");
    vi.stubGlobal("localStorage", memoryStorage());
    expect(render("/feed")).not.toContain("Повернути фільтри");
  });

  it("is a toast, not a link: role=status, the text, a gold «Повернути» and ✕, both labelled", () => {
    withSaved("maxPrice=2500&brand=mint");
    for (const [url, page] of [
      ["/feed", "feed"],
      ["/", "catalog"],
    ] as const) {
      const html = render(url, page);
      const toast = /<div[^>]*role="status"[^>]*>.*?<\/div>/.exec(
        html.slice(html.indexOf("_toast") - 20),
      )?.[0];
      expect(toast).toContain("Повернути фільтри: MINT, Ціна: до 2500 грн");
      // The whole text in the title (a long one ends in «…»).
      expect(toast).toMatch(
        /<span[^>]*title="Повернути фільтри: MINT, Ціна: до 2500 грн"/,
      );
      expect(toast).toMatch(
        /<button[^>]*aria-label="Повернути фільтри: MINT, Ціна: до 2500 грн"[^>]*>Повернути<\/button>/,
      );
      expect(toast).toMatch(/<button[^>]*aria-label="Закрити підказку"[^>]*>/);
    }
  });

  it("is shown once per browser session: never again on another page, a re-render or a swipe", () => {
    const { session } = withSaved("maxPrice=2500&brand=mint");
    expect(render("/feed")).toContain("Повернути фільтри: MINT");
    // It marks the session as soon as it shows (an effect in the browser; gone by itself after
    // 6 s counts too: it does not answer it, the session mark is enough).
    markRestoreHintShown(session);
    expect(session.getItem(RESTORE_HINT_SHOWN_KEY)).toBe("1");
    expect(render("/feed")).not.toContain("Повернути фільтри");
    expect(render("/feed")).not.toContain("Повернути фільтри");
    expect(render("/", "catalog")).not.toContain("Повернути фільтри");
    expect(render("/feed?gender=women")).not.toContain("Повернути фільтри");
    // A new browser session: offered again (it was not answered).
    vi.stubGlobal("sessionStorage", memoryStorage());
    expect(render("/", "catalog")).toContain("Повернути фільтри: MINT");
  });

  it("after «Повернути» or ✕: not again — in later sessions too — until the saved filters change", () => {
    const { storage } = withSaved("maxPrice=2500&brand=mint");
    markOffered(storage);
    expect(storage.getItem(OFFERED_FILTERS_KEY)).toBe(
      "maxPrice=2500&brand=mint",
    );
    vi.stubGlobal("sessionStorage", memoryStorage());
    expect(render("/feed")).not.toContain("Повернути фільтри");
    expect(render("/", "catalog")).not.toContain("Повернути фільтри");
    // «Повернути» applied the same set (the page saves it again): still answered.
    saveFilters(
      storage,
      parseFilters(new URLSearchParams("maxPrice=2500&brand=mint")),
    );
    expect(render("/feed")).not.toContain("Повернути фільтри");
    // Another set saved: offered again.
    saveFilters(storage, parseFilters(new URLSearchParams("brand=mint")));
    expect(render("/feed")).toContain("Повернути фільтри: MINT");
  });

  it("one rule for every page: the answer is the stored set, whatever part a page offers", () => {
    const storage = memoryStorage();
    const session = memoryStorage();
    storage.setItem(SAVED_FILTERS_KEY, "category=dresses&brand=mint");
    const offer = parseFilters(new URLSearchParams("brand=mint"));
    expect(shouldOfferRestore(offer, true, storage, session)).toBe(true);
    expect(shouldOfferRestore(offer, false, storage, session)).toBe(false);
    expect(shouldOfferRestore(null, true, storage, session)).toBe(false);
    markOffered(storage);
    // The home page offers only «MINT» of it; /feed all of it: both see the answer.
    expect(shouldOfferRestore(offer, true, storage, session)).toBe(false);
    expect(
      shouldOfferRestore(
        parseFilters(new URLSearchParams("category=dresses&brand=mint")),
        true,
        storage,
        session,
      ),
    ).toBe(false);
    const fresh = memoryStorage();
    fresh.setItem(SAVED_FILTERS_KEY, "brand=gunia");
    expect(restoreHintShown(session)).toBe(false);
    markRestoreHintShown(session);
    expect(shouldOfferRestore(offer, true, fresh, session)).toBe(false);
  });

  it("«Повернути» brings the filters back and closes; ✕ and Escape close; hover and focus pause", () => {
    const calls: string[] = [];
    const view: ReactElement<AnyProps> = RestoreFiltersToastView({
      label: "Повернути фільтри: Gepur, Розмір S",
      onRestore: () => calls.push("restore"),
      onClose: () => calls.push("close"),
      onPause: () => calls.push("pause"),
      onResume: () => calls.push("resume"),
    });
    const buttons = findAll(view, "button");
    buttons[0]?.props.onClick?.();
    buttons[1]?.props.onClick?.();
    view.props.onKeyDown?.({ key: "Escape" });
    view.props.onMouseEnter?.();
    view.props.onMouseLeave?.();
    view.props.onFocus?.();
    view.props.onBlur?.();
    expect(calls).toEqual([
      "restore",
      "close",
      "close",
      "pause",
      "resume",
      "pause",
      "resume",
    ]);
    // native <button>s: Enter and Space work from the keyboard
    expect(buttons.map((b) => b.props.type)).toEqual(["button", "button"]);
  });

  it("goes by itself after 6 s; the pointer over it pauses the time left; 200 ms fade", () => {
    vi.useFakeTimers();
    try {
      expect(TOAST_MS).toBe(6000);
      expect(TOAST_FADE_MS).toBe(200);
      const done = vi.fn();
      const timer = createCountdown(TOAST_MS, done);
      vi.advanceTimersByTime(5999);
      expect(done).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(done).toHaveBeenCalledOnce();

      const paused = vi.fn();
      const hover = createCountdown(TOAST_MS, paused);
      vi.advanceTimersByTime(2000);
      hover.pause();
      vi.advanceTimersByTime(60_000);
      expect(paused).not.toHaveBeenCalled();
      hover.resume();
      vi.advanceTimersByTime(3999);
      expect(paused).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(paused).toHaveBeenCalledOnce();

      const closed = vi.fn();
      createCountdown(TOAST_MS, closed).cancel();
      vi.advanceTimersByTime(10_000);
      expect(closed).not.toHaveBeenCalled();
      timer.cancel();
    } finally {
      vi.useRealTimers();
    }
    const css = readFileSync(
      new URL("../catalog/RestoreFiltersToast.module.css", import.meta.url),
      "utf8",
    );
    expect(css).toMatch(/position: fixed;/);
    expect(css).toMatch(/animation: toast-in 200ms/);
    expect(css).toMatch(/transition: opacity 200ms/);
    // Small: 14px, 10px 14px, 12px gaps, 8px corners, ≤ 420px; bottom centre, 24px up.
    const rule = (selector: string) =>
      new RegExp(`${selector} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";
    const toast = rule("\\.toast");
    for (const value of [
      "font-size: 14px;",
      "padding: 10px 14px;",
      "gap: 12px;",
      "border-radius: 8px;",
      "max-width: min(420px",
      "bottom: calc(24px",
      "left: 50%;",
      "transform: translateX(-50%);",
    ]) {
      expect(toast).toContain(value);
    }
    expect(rule("\\.text")).toMatch(
      /overflow: hidden;\s*text-overflow: ellipsis;\s*white-space: nowrap;/,
    );
    expect(rule("\\.restore")).toMatch(/padding: 6px 14px;\s*font-size: 14px;/);
    expect(rule("\\.close svg")).toMatch(/width: 16px;\s*height: 16px;/);
  });
});

type AnyProps = Record<string, unknown> & {
  children?: ReactNode;
  type?: string;
  onClick?: () => void;
  onKeyDown?: (event: { key: string }) => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
};

/** Elements of `type` in a rendered element tree (no DOM). */
function findAll(node: ReactNode, type: string): ReactElement<AnyProps>[] {
  if (Array.isArray(node))
    return node.flatMap((n) => findAll(n as ReactNode, type));
  if (!isValidElement<AnyProps>(node)) return [];
  const own = node.type === type ? [node] : [];
  return [...own, ...findAll(node.props.children, type)];
}

describe("links between / and /feed carry the filters", () => {
  it("the banner on / opens /feed with the same filters", () => {
    const html = render("/?maxPrice=2500&brand=mint&brand=gunia", "catalog");
    expect(html).toContain(
      'href="/feed?maxPrice=2500&amp;brand=mint&amp;brand=gunia"',
    );
  });

  it("the header's swipe icon and logo keep them", () => {
    const noop = () => {};
    const html = renderToString(
      <MemoryRouter>
        <BuyerHeaderView
          mode="full"
          enter={null}
          content={{
            pathname: "/feed",
            search: "?maxPrice=2500&brand=mint",
            city: { kind: "all" },
            onCity: noop,
            language: "UA",
            onLanguage: noop,
            newFavorites: 0,
          }}
          reveal={false}
          panelId="p"
          fullHeight={null}
          barHeight={null}
          animating={false}
          reduceMotion
          onToggle={noop}
          onLogo={noop}
        />
      </MemoryRouter>,
    );
    const link = (label: string) =>
      html.match(new RegExp(`<a[^>]*aria-label="${label}"[^>]*>`))?.[0] ?? "";
    expect(link("Свайпати")).toContain(
      'href="/feed?maxPrice=2500&amp;brand=mint"',
    );
    expect(link("FULLA — на головну")).toContain(
      'href="/?maxPrice=2500&amp;brand=mint"',
    );
  });
});

describe("/feed with the size filter", () => {
  const sized = (id: string, labels: string[]): FeedCard => ({
    ...card(id, "Cape", 1500),
    sizes: labels.map((label) => ({ label, available: true })),
  });

  function renderFeed(url: string) {
    const client = new QueryClient();
    client.setQueryData(feedQueryKey, {
      items: [
        sized("s1", ["S", "M"]),
        card("plain", "Mint", 900),
        sized("s2", ["xs"]),
        sized("s3", ["m"]),
      ],
    });
    return renderToString(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[url]}>
          <FeedPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }

  it("shows only the unviewed cards that have a chosen size in stock", () => {
    expect(shownCards(renderFeed("/feed?size=M"))).toEqual(["s1", "s3"]);
    expect(shownCards(renderFeed("/feed?size=XS"))).toEqual(["s2"]);
    // The chip is in the panel («Застосовані фільтри»), not over the card.
    expect(renderFeed("/feed?size=M")).not.toContain(
      'aria-label="Скинути фільтр: розмір M"',
    );
  });
});

describe("the next card while the top card is flipped (no see-through flip)", () => {
  const css = readFileSync("src/features/feed/FeedPage.module.css", "utf8");

  it("the deck tells its CSS whether the top card is flipped or flying off", () => {
    const deck = render("/feed").match(/<div[^>]*role="region"[^>]*>/)?.[0];
    expect(deck).toContain('data-flipped="false"');
    expect(deck).toContain('data-flying="false"');
  });

  it("hides the next card at once on a flip and shows it only after the flip back", () => {
    expect(css).toMatch(
      /\.deck\[data-flipped="true"\] > \.underCard\s*{[^}]*visibility: hidden;[^}]*transition: none;/,
    );
    expect(css).toMatch(
      /\.underCard\s*{[^}]*transition: visibility 0s linear var\(--card-flip-duration\);/,
    );
  });

  it("shows the next card at once when the top card flies off, and without motion", () => {
    expect(css).toMatch(
      /\.deck\[data-flying="true"\] > \.underCard\s*{\s*transition: none;/,
    );
    expect(css).toMatch(
      /prefers-reduced-motion: reduce\)[\s\S]*\.underCard\s*{[^}]*transition: none;/,
    );
  });

  it("uses the card's own flip duration", () => {
    const card = readFileSync(
      "src/shared/ProductCard/ProductCard.module.css",
      "utf8",
    );
    const tokens = readFileSync("src/shared/tokens.css", "utf8");
    expect(card).toMatch(/transition: transform var\(--card-flip-duration\)/);
    expect(tokens).toMatch(/--card-flip-duration: \d+ms;/);
  });
});

describe("«Повернути попередню» (ADR-0021)", () => {
  const css = readFileSync("src/features/feed/FeedPage.module.css", "utf8");
  const desktop = css.slice(css.indexOf("@media (min-width: 1024px)"));
  const undoEntry = (cardId: string) => ({
    cardId,
    direction: "left" as const,
    addedToFavorites: false,
    progressBefore: emptyProgress,
    scoresBefore: NO_SCORES,
  });
  const idle = { flying: false, returning: false, panelOpen: false };
  const button = (props: Partial<Parameters<typeof UndoButton>[0]> = {}) =>
    UndoButton({
      disabled: true,
      nothingToUndo: true,
      onUndo: () => {},
      ...props,
    });

  it("is there at once on the first card: «Повернути» under a round arrow, grey and unavailable", () => {
    const html = render("/feed");
    const tag = html.match(
      /<button[^>]*aria-label="Повернути попередню"[^>]*>/,
    )?.[0];
    expect(tag).toBeDefined();
    expect(tag).toContain('aria-disabled="true"');
    expect(tag).toContain(`title="${feedTexts.undoNothing}"`);
    expect(html).toMatch(
      /aria-label="Повернути попередню"[^>]*><span class="[^"]*_undoCircle_[^"]*"><svg[\s\S]*?<\/svg><\/span><span class="[^"]*_undoText_[^"]*" aria-hidden="true">Повернути<\/span><\/button>/,
    );
    // Grey, not faded away: the muted text colour (≥ 3:1), opacity 1, a not-allowed cursor.
    const off =
      /\n\.undoButton\[aria-disabled="true"\],[^{]*\{([^}]*)\}/.exec(
        css,
      )?.[1] ?? "";
    expect(off).toContain("color: var(--color-text-muted);");
    expect(off).toContain("opacity: 1;");
    expect(off).toContain("cursor: not-allowed;");
  });

  it("after a swipe it works: black, the keys in its title; a click returns the card and says so", () => {
    const history = pushUndo(emptyUndoHistory("k"), "k", undoEntry("card-1"));
    const allowed = canUndo(undoEntries(history, "k"), idle);
    expect(allowed).toBe(true);
    const onUndo = vi.fn();
    const active = button({ disabled: !allowed, nothingToUndo: false, onUndo });
    expect(active.props["aria-disabled"]).toBe(false);
    expect(active.props.title).toBe(feedTexts.undoTitle);
    expect(feedTexts.undoTitle).toContain("⌫ або Ctrl/Cmd+Z");
    (active.props.onClick as () => void)();
    expect(onUndo).toHaveBeenCalledOnce();
    // The click: FeedPage.undo — the swiped card back on top of the deck.
    const result = undoLast(history, "k", {
      favorites: { remove: () => [] },
      forgetViewed: () => {},
    });
    expect(result?.entry.cardId).toBe("card-1");
    expect(deckAfterUndo(["card-2", "card-3"], "card-1")).toEqual([
      "card-1",
      "card-2",
      "card-3",
    ]);
    // …and «Картку повернуто» in the live region, a new line each time.
    expect(renderToString(<UndoNotice count={0} />)).not.toContain(
      feedTexts.undone,
    );
    const notice = renderToString(<UndoNotice count={1} />);
    expect(notice).toContain('aria-live="polite"');
    expect(notice).toContain(`<p>${feedTexts.undone}</p>`);
  });

  it("unavailable, a click does nothing", () => {
    const onUndo = vi.fn();
    (button({ onUndo }).props.onClick as () => void)();
    expect(onUndo).not.toHaveBeenCalled();
  });

  it("left of the card under ✕ on a laptop and as large as ✕; between ✕ and ♡ and smaller on a phone", () => {
    expect(css).toContain('"skip undo like"');
    expect(desktop).toContain('grid-template-areas: "skip deck like";');
    expect(desktop).toMatch(
      /\.undoButton \{\s*grid-area: skip;\s*align-self: end;\s*margin-bottom: 0;/,
    );
    expect(css).toContain(
      "--feed-undo-size: calc(var(--feed-action-size) - 8px);",
    );
    expect(desktop).toContain("--feed-undo-size: var(--feed-action-size);");
  });
});

describe("«Застосовані фільтри» at the top of the panel", () => {
  const panel = (chips: Parameters<typeof FilterPanel>[0]["applied"]) =>
    renderToString(
      <FilterPanel
        id="feed-filters"
        isDrawer
        onClose={() => {}}
        appliedPrice={{ min: 0, max: 999 }}
        onApplyPrice={() => {}}
        onResetPrice={() => {}}
        brandOptions={[]}
        selectedBrands={[]}
        onToggleBrand={() => {}}
        sizeOptions={[]}
        selectedSizes={["3XL"]}
        onToggleSize={() => {}}
        onResetAll={() => {}}
        resultCount={4}
        announcement={null}
        applied={chips}
      />,
    );

  it("chips «× 3XL», «× 0 – 999 грн», «× Сукні» first, before the groups; «Скинути» only at the bottom", () => {
    const html = panel({
      chips: [
        {
          id: "category:dresses",
          label: "Сукні",
          removeLabel: "Скинути фільтр: Сукні",
        },
        {
          id: "size:3XL",
          label: "Розмір 3XL",
          short: "3XL",
          removeLabel: "Скинути фільтр: розмір 3XL",
        },
        {
          id: "price",
          label: "Ціна: 0 – 999 грн",
          short: "0 – 999 грн",
          removeLabel: "Скинути фільтр: ціна 0 – 999 грн",
        },
      ],
      onRemove: () => {},
    });
    expect(html).toContain(">Застосовані фільтри<");
    // The cross before the value.
    expect(html).toMatch(
      /aria-label="Скинути фільтр: розмір 3XL"[^>]*><svg[\s\S]*?<\/svg><span>3XL<\/span>/,
    );
    expect(html).toContain("<span>0 – 999 грн</span>");
    expect(html).toContain("<span>Сукні</span>");
    expect(html.indexOf("<span>Сукні</span>")).toBeLessThan(
      html.indexOf(">Розмір<"),
    );
    // No «Скинути все» under the chips: one «Скинути» in the bar at the bottom, after the groups.
    expect(html).not.toContain(">Скинути все<");
    const footer = html.search(/class="[^"]*_panelFooter_/);
    expect(footer).toBeGreaterThan(html.indexOf(">Розмір<"));
    expect(html.slice(footer)).toMatch(/_resetButton_[^"]*">Скинути</);
  });

  it("no block without active filters", () => {
    expect(panel({ chips: [], onRemove: () => {} })).not.toContain(
      "Застосовані фільтри",
    );
  });
});

describe("«?» never covers the card, and nothing stands between the header and the card", () => {
  const css = readFileSync("src/features/feed/FeedPage.module.css", "utf8");
  const desktop = css.slice(css.indexOf("@media (min-width: 1024px)"));
  const rule = (source: string, selector: string) =>
    new RegExp(
      `\\n\\s*${selector.replace(/[.>[\]]/g, "\\$&")} \\{([^}]*)\\}`,
    ).exec(source)?.[1] ?? "";

  it("with a card, «?» is in the stage atop the «Сподобалось» column, so «Повернути» stays in the middle", () => {
    const hint = rule(css, ".stage > .hintWrap");
    expect(hint).toContain("grid-area: like;");
    expect(hint).toContain("justify-self: end;");
    expect(hint).toContain("align-self: start;");
    // Not laid over anything: no absolute «?» or row above the card.
    expect(rule(css, ".topBar")).not.toMatch(/position:\s*absolute/);
    expect(rule(desktop, ".topBar")).not.toMatch(/position:\s*absolute/);
    const page = readFileSync("src/features/feed/FeedPage.tsx", "utf8");
    expect(page).toContain(
      "{!cardShown && <div className={styles.topBar}>{hintButton}</div>}",
    );
  });

  it("the card starts --space-2 under the header, with no negative margin, and its height counts that", () => {
    const header = readFileSync("src/shared/BuyerHeader.module.css", "utf8");
    expect(header).toMatch(
      /\.header\[data-feed\] \{\s*margin-bottom: var\(--space-2\);\s*\}/,
    );
    expect(css).toContain("--feed-header-gap: var(--space-2);");
    expect(css).not.toContain("--feed-top");
    expect(css).not.toMatch(/margin-top:\s*calc\([^)]*-\s*var/);
    // Nothing under the card on a laptop: «Повернути» is in the column of «Не сьогодні».
    expect(desktop).toContain("--feed-actions: 0px;");
    expect(desktop).toMatch(
      /\.undoButton \{\s*grid-area: skip;\s*align-self: end;/,
    );
    // «Що показати?» above the card is counted too while it is there.
    expect(rule(css, ".page[data-offer]")).toContain("--feed-offer:");
    expect(css).toMatch(/var\(--feed-header-gap\) \+ var\(--feed-offer\)/);
  });

  it("the row of filter chips above the card is counted in its height (--feed-filters)", () => {
    expect(css).toContain("--feed-filters-height: 44px;");
    expect(css).toContain(
      "--feed-filters: calc(var(--feed-filters-height) + var(--space-1));",
    );
    expect(css).toMatch(
      /--feed-chrome: calc\([^;]*var\(--feed-filters\) \+ var\(--feed-personal\)/,
    );
    expect(rule(css, ".filtersBar")).toContain(
      "height: var(--feed-filters-height);",
    );
    // On a laptop the hints («Для холодної погоди») sit in the row of «Фільтри», centred over
    // the card (beside it the card covered them): no row of their own.
    expect(css).toMatch(
      /\.personalRow \{\s*position: absolute;\s*top: 0;\s*left: 50%;/,
    );
    expect(css).toMatch(
      /\.personalRow \{[^}]*height: var\(--feed-filters-height\);/,
    );
  });
});
