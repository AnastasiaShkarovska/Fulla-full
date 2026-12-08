import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearFavorites } from "../../features/favorites/FavoritesPage";
import {
  createProductList,
  type ListChange,
  type SavedProduct,
} from "../productLists";
import type { KeyValueStorage } from "../storage";
import { initialSavedProductsState } from "./savedProductsState";
import { SavedProductsView } from "./SavedProducts";
import { CLEAR_CONFIRM_MS, createTwoStepConfirm } from "../twoStepConfirm";
import { ClearAllButtonView } from "./ClearAllButton";

/**
 * «Очистити все» on «Вподобане»: the first press asks «Точно очистити?», a second one within
 * 4 s removes every product the way its own «✕» does; without it the button comes back.
 */

const product = (id: string): SavedProduct => ({
  id,
  name: `Товар ${id}`,
  brandName: "Бренд",
  priceUah: 1000,
  photoUrl: `https://example.com/${id}.jpg`,
  productUrl: `https://brand.example/${id}`,
});

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

/** A favourites list of three products, and the changes it reports (what the sync sends). */
function savedList() {
  const storage = memoryStorage();
  const list = createProductList("test.favorites", () => storage);
  ["a", "b", "c"].forEach((id) => list.add(product(id)));
  const changes: ListChange[] = [];
  list.onLocalChange((change) => changes.push(change));
  return { list, changes };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("«Очистити все»", () => {
  it("two presses clear the list, through the same removal as each «✕»", () => {
    const { list, changes } = savedList();
    const confirm = createTwoStepConfirm(() => undefined);
    const clear = () => clearFavorites(list);
    confirm.press(clear);
    expect(list.read()).toHaveLength(3);
    confirm.press(clear);
    expect(list.read()).toEqual([]);
    // One «remove» per product: a buyer's removals reach the server like a «✕» would send them.
    expect(changes).toEqual([
      { type: "remove", id: "a" },
      { type: "remove", id: "b" },
      { type: "remove", id: "c" },
    ]);
  });

  it("one press only asks; without a second press within 4 s the button comes back", () => {
    vi.useFakeTimers();
    const { list } = savedList();
    const states: boolean[] = [];
    const confirm = createTwoStepConfirm((confirming) =>
      states.push(confirming),
    );
    const clear = () => clearFavorites(list);
    confirm.press(clear);
    vi.advanceTimersByTime(CLEAR_CONFIRM_MS - 1);
    expect(states).toEqual([true]);
    vi.advanceTimersByTime(1);
    expect(states).toEqual([true, false]);
    // The next press asks again, it never clears at once.
    confirm.press(clear);
    expect(list.read()).toHaveLength(3);
    confirm.press(clear);
    expect(list.read()).toEqual([]);
  });

  it("says «Очистити все», then «Точно очистити?»", () => {
    const idle = renderToString(
      <ClearAllButtonView confirming={false} onPress={() => undefined} />,
    );
    expect(idle).toMatch(/<button type="button"[^>]*>Очистити все<\/button>/);
    expect(idle).not.toContain("data-confirming");
    const asking = renderToString(
      <ClearAllButtonView confirming onPress={() => undefined} />,
    );
    expect(asking).toMatch(/data-confirming="true"[^>]*>Точно очистити\?</);
  });

  function page(items: SavedProduct[]) {
    return renderToString(
      <MemoryRouter>
        <SavedProductsView
          titleId="t"
          title="Вподобане"
          items={items}
          emptyText="Порожньо"
          emptyLinks={[{ to: "/feed", text: "Почати свайпати" }]}
          listLabel="Вподобані товари"
          removeLabel="Прибрати"
          onRemove={() => undefined}
          onClearAll={() => undefined}
          limit={25}
          state={initialSavedProductsState}
          dispatch={() => undefined}
          reduceMotion
          requestFocus={() => undefined}
        />
      </MemoryRouter>,
    );
  }

  it("in the title's row, right of it; none while the list is empty", () => {
    const html = page([product("a")]);
    expect(html).toMatch(
      /_head_[^"]*"><h1[\s\S]*?<\/h1><button[^>]*_clearAll_[^>]*>Очистити все<\/button><\/div>/,
    );
    const empty = page([]);
    expect(empty).not.toContain("Очистити все");
    expect(empty).toContain("Порожньо");
  });

  it("the look: a text button, 14px uppercase, #2E2E2B; underline on hover; red while asking", () => {
    const css = readFileSync(
      "src/shared/SavedProducts/SavedProducts.module.css",
      "utf8",
    );
    const tokens = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokens).toContain("--color-clear-all: #2e2e2b;");
    expect(tokens).toContain("--color-clear-all-confirm: #a33a2b;");
    const base = /\.clearAll \{([^}]*)\}/.exec(css)?.[1] ?? "";
    for (const rule of [
      "margin-left: auto;",
      "background: none;",
      "border: none;",
      "color: var(--color-clear-all);",
      "font-size: 14px;",
      "letter-spacing: 0.06em;",
      "text-transform: uppercase;",
    ]) {
      expect(base).toContain(rule);
    }
    // Over the global button:hover (index.css): still no fill, only the underline.
    const hover =
      /\.clearAll:hover:not\(:disabled\) \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(hover).toContain("background: none;");
    expect(hover).toContain("color: var(--color-clear-all);");
    expect(hover).toContain("text-decoration: underline;");
    expect(css).toMatch(
      /\.clearAll\[data-confirming\],\s*\.clearAll\[data-confirming\]:hover:not\(:disabled\) \{\s*color: var\(--color-clear-all-confirm\);/,
    );
    expect(css).toMatch(/\.head \{[^}]*justify-content: space-between;/);
  });
});
