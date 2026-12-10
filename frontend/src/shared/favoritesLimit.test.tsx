import { afterEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { FavoritesLimitDialogView } from "./FavoritesLimitDialog";
import { FavoritesUpsell, favoritesUpsell } from "./FavoritesUpsell";
import {
  FAVORITES_LIMIT_ACCOUNT,
  FAVORITES_LIMIT_GUEST,
  FAVORITES_LIMIT_PLUS,
  hideFavoritesLimit,
  isNearLimit,
  favoritesLimitFor,
} from "./favoritesLimit";
import {
  addToFavorites,
  createProductList,
  favoriteAddResult,
  toggleFavorite,
  type SavedProduct,
} from "./productLists";
import { SavedProductsView } from "./SavedProducts/SavedProducts";
import { initialSavedProductsState } from "./SavedProducts/savedProductsState";
import { memoryStorage } from "./testStorage";
import { MemoryRouter } from "react-router";

const product = (id: string): SavedProduct => ({
  id,
  name: `Товар ${id}`,
  brandName: "Lileya",
  priceUah: 1000,
  photoUrl: "https://img.example/x.jpg",
  productUrl: "https://brand.example/x",
});

function fullList(count: number) {
  const storage = memoryStorage();
  const list = createProductList("test.favorites", () => storage);
  for (let i = 1; i <= count; i += 1) list.add(product(`p${i}`));
  return list;
}

afterEach(() => hideFavoritesLimit());

describe("favourites limit", () => {
  it("is 50 for a guest, 120 for a buyer and 220 with FULLA+ (ADR-0012)", () => {
    expect(FAVORITES_LIMIT_GUEST).toBe(50);
    expect(FAVORITES_LIMIT_ACCOUNT).toBe(120);
    expect(FAVORITES_LIMIT_PLUS).toBe(220);
    expect(favoritesLimitFor(false)).toEqual({
      limit: 50,
      isAccount: false,
      tier: "guest",
    });
    // A buyer: the server's limit (GET /api/buyer/me favoritesLimit); 120 until it is known.
    expect(favoritesLimitFor(true)).toEqual({
      limit: 120,
      isAccount: true,
      tier: "account",
    });
    expect(favoritesLimitFor(true, 120)).toMatchObject({ tier: "account" });
    expect(favoritesLimitFor(true, 220)).toEqual({
      limit: 220,
      isAccount: true,
      tier: "plus",
    });
    // A guest's limit never comes from the server.
    expect(favoritesLimitFor(false, 220).limit).toBe(50);
  });

  it("a buyer can add 120; the 121st is not added", () => {
    const list = fullList(119);
    expect(addToFavorites(product("p120"), list, FAVORITES_LIMIT_ACCOUNT)).toBe(
      "added",
    );
    expect(addToFavorites(product("p121"), list, FAVORITES_LIMIT_ACCOUNT)).toBe(
      "limit",
    );
  });

  it("with FULLA+ 220; after cancelling, 150 saved stay but nothing new fits under 120", () => {
    const list = fullList(219);
    expect(addToFavorites(product("p220"), list, FAVORITES_LIMIT_PLUS)).toBe(
      "added",
    );
    expect(addToFavorites(product("p221"), list, FAVORITES_LIMIT_PLUS)).toBe(
      "limit",
    );
    const cancelled = fullList(150);
    expect(
      addToFavorites(product("new"), cancelled, FAVORITES_LIMIT_ACCOUNT),
    ).toBe("limit");
    expect(cancelled.read()).toHaveLength(150);
  });

  it("a guest can add 50; the 51st is not added", () => {
    const list = fullList(0);
    for (let i = 1; i <= 50; i += 1) {
      expect(
        addToFavorites(product(`p${i}`), list, FAVORITES_LIMIT_GUEST),
      ).toBe("added");
    }
    expect(addToFavorites(product("p51"), list, FAVORITES_LIMIT_GUEST)).toBe(
      "limit",
    );
    expect(list.read()).toHaveLength(50);
    expect(list.has("p51")).toBe(false);
  });

  it("adding a product that is already there is fine at the limit (no dialog)", () => {
    const list = fullList(50);
    expect(addToFavorites(product("p3"), list, FAVORITES_LIMIT_GUEST)).toBe(
      "already",
    );
    expect(favoriteAddResult(list.read(), "p3", 50)).toBe("already");
    expect(list.read()).toHaveLength(50);
  });

  it("the catalogue heart stays empty at the limit and can still remove", () => {
    const list = fullList(50);
    expect(toggleFavorite(product("new"), list, 50)).toBe("limit");
    expect(list.has("new")).toBe(false);
    expect(toggleFavorite(product("p1"), list, 50)).toBe("removed");
    expect(toggleFavorite(product("new"), list, 50)).toBe("added");
  });

  it("warns when 3 or fewer places are left", () => {
    expect(isNearLimit(46, 50)).toBe(false);
    expect(isNearLimit(47, 50)).toBe(true);
    expect(isNearLimit(50, 50)).toBe(true);
  });

  it("how to keep more: a guest logs in, a buyer gets FULLA+, FULLA+ is the top", () => {
    expect(favoritesUpsell("guest")).toEqual({
      text: "Увійди — і зберігай до 120 речей",
      to: "/login",
    });
    expect(favoritesUpsell("account")).toEqual({
      text: "З FULLA+ — до 220 речей",
      to: "/plus",
    });
    expect(favoritesUpsell("plus")).toBeNull();
  });
});

type AnyProps = Record<string, unknown> & { children?: ReactNode };
function elements(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<AnyProps>(node)) return [];
  return [node, ...elements(node.props.children)];
}
const text = (node: ReactNode): string =>
  Array.isArray(node)
    ? node.map(text).join("")
    : typeof node === "string" || typeof node === "number"
      ? String(node)
      : isValidElement<AnyProps>(node)
        ? text(node.props.children)
        : "";

describe("«Вподобане заповнене» dialog", () => {
  const base = {
    open: true,
    titleId: "limit",
    reduceMotion: true,
    onRegister: () => {},
    onFavorites: () => {},
    onClose: () => {},
  };
  const buttons = (tree: ReactNode) =>
    elements(tree).filter((e) => e.type === "button");

  it("guest: «(50 з 50)» never breaks, the text, ✕ and two actions — no «Скасувати»", () => {
    const tree = FavoritesLimitDialogView({
      ...base,
      limit: 50,
      isAccount: false,
    });
    const all = elements(tree);
    expect(text(all.find((e) => e.type === "h2"))).toBe(
      "Вподобане заповнене (50\u00A0з\u00A050)",
    );
    expect(text(all.find((e) => e.type === "p"))).toBe(
      "Щоб зберігати більше товарів, створіть акаунт. Або звільніть місце у вподобаному.",
    );
    const all_buttons = buttons(tree);
    expect(all_buttons[0]?.props["aria-label"]).toBe("Закрити");
    expect(all_buttons.slice(1).map(text)).toEqual([
      "Зареєструватися",
      "Перейти у вподобане",
    ]);
    expect(all_buttons.map(text)).not.toContain("Скасувати");
    expect(all[0]?.props.role).toBe("alertdialog");
  });

  it("guest: «Увійди — і зберігай до 120 речей» leads to /login", () => {
    const onUpsell = vi.fn();
    const tree = FavoritesLimitDialogView({
      ...base,
      limit: 50,
      isAccount: false,
      tier: "guest",
      onUpsell,
    });
    const upsell = buttons(tree).find((b) => b.props["data-upsell"]);
    expect(text(upsell)).toBe("Увійди — і зберігай до 120 речей");
    (upsell?.props.onClick as () => void)();
    expect(onUpsell).toHaveBeenCalledWith("/login");
  });

  it("buyer: the text as before, one full-width action and «З FULLA+ — до 220 речей»", () => {
    const onUpsell = vi.fn();
    const tree = FavoritesLimitDialogView({
      ...base,
      limit: 120,
      isAccount: true,
      tier: "account",
      onUpsell,
    });
    const all = elements(tree);
    expect(text(all.find((e) => e.type === "h2"))).toBe(
      "Вподобане заповнене (120\u00A0з\u00A0120)",
    );
    expect(text(all.find((e) => e.type === "p"))).toBe(
      "Видаліть кілька товарів, щоб додати нові.",
    );
    const upsell = buttons(tree).find((b) => b.props["data-upsell"]);
    expect(text(upsell)).toBe("З FULLA+ — до 220 речей");
    (upsell?.props.onClick as () => void)();
    expect(onUpsell).toHaveBeenCalledWith("/plus");
    expect(
      buttons(tree)
        .filter((b) => !b.props["data-upsell"])
        .slice(1)
        .map(text),
    ).toEqual(["Перейти у вподобане"]);
  });

  it("FULLA+: «(220 з 220)» and nothing more to offer", () => {
    const tree = FavoritesLimitDialogView({
      ...base,
      limit: 220,
      isAccount: true,
      tier: "plus",
      onUpsell: () => {},
    });
    expect(text(elements(tree).find((e) => e.type === "h2"))).toBe(
      "Вподобане заповнене (220\u00A0з\u00A0220)",
    );
    expect(buttons(tree).some((b) => b.props["data-upsell"])).toBe(false);
  });

  it("✕, Esc and the backdrop close it, and nothing is added", () => {
    const list = fullList(50);
    // the like that opened the dialog was refused
    expect(addToFavorites(product("new"), list, 50)).toBe("limit");

    const onClose = vi.fn();
    const tree = FavoritesLimitDialogView({
      ...base,
      limit: 50,
      isAccount: false,
      onClose,
    });
    const dialog = elements(tree)[0];
    // ✕
    (buttons(tree)[0]?.props.onClick as () => void)();
    // Esc: the native <dialog> fires «cancel»
    (dialog?.props.onCancel as (event: { preventDefault(): void }) => void)({
      preventDefault: () => {},
    });
    // a click on the backdrop = on the <dialog> element itself
    const backdrop = { target: "dialog", currentTarget: "dialog" };
    (dialog?.props.onClick as (event: unknown) => void)(backdrop);
    expect(onClose).toHaveBeenCalledTimes(3);
    expect(list.read()).toHaveLength(50);
    expect(list.has("new")).toBe(false);
  });
});

describe("the counter next to «Вподобане»", () => {
  function render(count: number, limit = 50, hint?: ReactNode) {
    return renderToString(
      <MemoryRouter>
        <SavedProductsView
          titleId="favorites-title"
          title="Вподобане"
          items={Array.from({ length: count }, (_, i) => product(`p${i}`))}
          emptyText="—"
          emptyLinks={[]}
          listLabel="Вподобані товари"
          removeLabel="Прибрати з вподобаного"
          onRemove={() => {}}
          limit={limit}
          limitHint={hint}
          state={initialSavedProductsState}
          dispatch={() => {}}
          reduceMotion
          requestFocus={() => {}}
        />
      </MemoryRouter>,
    );
  }

  it("shows «N з 50», with the warning when ≤ 3 places are left", () => {
    const calm = render(18);
    expect(calm).toMatch(/<span[^>]*>18 з 50<\/span>/);
    expect(calm).not.toContain("data-warning");
    expect(render(47)).toMatch(
      /<span[^>]*data-warning="true"[^>]*>47 з 50<\/span>/,
    );
    expect(render(0)).toContain(">0 з 50<");
  });

  it("a buyer «N з 120» and FULLA+ «N з 220»; after cancelling «150 з 120»", () => {
    expect(render(7, 120)).toContain(">7 з 120<");
    expect(render(7, 220)).toContain(">7 з 220<");
    expect(render(150, 120)).toMatch(/data-warning="true"[^>]*>150 з 120</);
  });

  it("the hint by the counter: /login for a guest, /plus for a buyer, none with FULLA+", () => {
    expect(render(3, 50, <FavoritesUpsell tier="guest" />)).toMatch(
      /<a[^>]*href="\/login"[^>]*>Увійди — і зберігай до 120 речей<\/a>/,
    );
    expect(render(3, 120, <FavoritesUpsell tier="account" />)).toMatch(
      /<a[^>]*href="\/plus"[^>]*>З FULLA\+ — до 220 речей<\/a>/,
    );
    expect(render(3, 220, <FavoritesUpsell tier="plus" />)).not.toContain(
      "data-upsell",
    );
  });
});
