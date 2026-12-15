import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { FeedCard, RecommendationRow } from "../../api/types";
import { forYouTexts as t } from "../../shared/messages";
import { ProductTile } from "../../shared/ProductCard/ProductTile";
import { FavoritesTabsView } from "./FavoritesPage";
import { ForYouView } from "./ForYou";
import {
  allUrl,
  guestRequest,
  recommendationsKey,
  tabAfterKey,
  tabOf,
  withTab,
} from "./forYouRules";

const card = (id: string, name: string, brandName = "Gunia"): FeedCard => ({
  id,
  name,
  brandName,
  priceUah: 1500,
  photoUrl: `https://img.example/${id}.jpg`,
  productUrl: `https://brand.example/${id}`,
});

const items = ["a", "b", "c", "d", "e"].map((id) => card(id, `Сукня ${id}`));

const liked: RecommendationRow = {
  kind: "LIKED",
  title: "Бо тобі сподобались «Сукня сатин»",
  subtitle: "Gunia · схожий крій і колір",
  sourceProduct: card("src", "Сукня сатин"),
  brandName: "Gunia",
  filters: { category: "dresses", color: "black" },
  items,
};

const brand: RecommendationRow = {
  kind: "BRAND",
  title: "Ти часто лайкаєш Gunia",
  subtitle: "Новинки бренду, яких ти ще не бачила",
  brandName: "Gunia",
  filters: { brand: "gunia" },
  items: ["f", "g", "h", "i", "j"].map((id) => card(id, `Топ ${id}`)),
};

const noop = () => {};

type AnyProps = Record<string, unknown> & { children?: ReactNode };

/** Every element of a tree (function components are not entered) that matches. */
function findAll(
  node: ReactNode,
  match: (element: ReactElement<AnyProps>) => boolean,
): ReactElement<AnyProps>[] {
  if (Array.isArray(node))
    return node.flatMap((child) => findAll(child, match));
  if (!isValidElement<AnyProps>(node)) return [];
  const here = match(node) ? [node] : [];
  return [...here, ...findAll(node.props.children, match)];
}

/** The element tree of a hook-free component (its own function called, its children not). */
function tree(element: ReactElement): ReactNode {
  const render = element.type as (props: unknown) => ReactNode;
  return render(element.props);
}

const html = (element: ReactElement) =>
  renderToString(<MemoryRouter>{element}</MemoryRouter>);

describe("«Для тебе»: the rows", () => {
  it("each row: the thing's thumbnail, title, grey subtitle, «Усі →» and its cards", () => {
    const out = html(
      <ForYouView
        rows={[liked, brand]}
        favoriteIds={new Set()}
        onOpen={noop}
        onLike={noop}
      />,
    );
    expect(out.match(/data-row-kind=/g)).toHaveLength(2);
    expect(out).toContain('data-row-thumb=""');
    expect(out).toContain('src="https://img.example/src.jpg"');
    expect(out).toContain(liked.title);
    expect(out).toContain(liked.subtitle);
    expect(out.match(/data-row-all=""/g)).toHaveLength(2);
    expect(out).toContain(t.all);
    // The brand row: a round mark with the first letter (no logo here).
    expect(out).toMatch(/data-row-logo="">G</);
    for (const item of [...liked.items, ...brand.items]) {
      expect(out).toContain(`src="${item.photoUrl}"`);
    }
  });

  it("the small card is the ONE tile with ♥; a click opens the card, ♥ likes", () => {
    const onOpen = vi.fn();
    const onLike = vi.fn();
    const rows = tree(
      <ForYouView
        rows={[liked]}
        favoriteIds={new Set(["b"])}
        onOpen={onOpen}
        onLike={onLike}
      />,
    );
    const row = findAll(rows, (el) => typeof el.type === "function")[0]!;
    const tiles = findAll(tree(row), (el) => el.type === ProductTile);
    expect(tiles).toHaveLength(5);
    const heart = (i: number) =>
      tiles[i]?.props.heart as { pressed: boolean; onToggle: () => void };
    expect(heart(1).pressed).toBe(true);
    expect(heart(0).pressed).toBe(false);
    heart(0).onToggle();
    expect(onLike).toHaveBeenCalledWith(items[0]);
    (tiles[2]?.props.onOpen as () => void)();
    expect(onOpen).toHaveBeenCalledWith(items[2]);
  });

  it("no rows (or a failed request): the hedgehog, the hint and «До стрічки»", () => {
    for (const props of [{ rows: [] }, { rows: null, failed: true }]) {
      const out = html(
        <ForYouView
          {...props}
          favoriteIds={new Set()}
          onOpen={noop}
          onLike={noop}
        />,
      );
      expect(out).toContain("data-for-you-empty");
      expect(out).toContain(
        "Лайкни кілька речей у стрічці, і тут з&#x27;являться підбірки для тебе",
      );
      expect(out).toMatch(/href="\/feed"[^>]*>До стрічки</);
      expect(out).toContain("fulla-hedgehog-icon");
    }
  });

  it("while loading: a status, not the empty state", () => {
    const out = html(
      <ForYouView
        rows={null}
        favoriteIds={new Set()}
        onOpen={noop}
        onLike={noop}
      />,
    );
    expect(out).toContain('role="status"');
    expect(out).not.toContain("data-for-you-empty");
  });

  it("«Усі →» opens /search with the row's filters", () => {
    expect(allUrl(liked)).toBe(
      "/search?q=%D0%A1%D1%83%D0%BA%D0%BD%D1%96&category=dresses&color=black",
    );
    expect(allUrl(brand)).toBe("/search?q=Gunia&brand=gunia");
  });
});

describe("«Для тебе»: the request", () => {
  it("a guest sends the last 50 likes and the swiped-away cards, never a liked one", () => {
    const likes = Array.from({ length: 60 }, (_, i) => `l${i}`);
    const request = guestRequest(likes, ["l59", "s1", "s2"]);
    expect(request.likedIds).toHaveLength(50);
    expect(request.likedIds[49]).toBe("l59");
    expect(request.skippedIds).toEqual(["s1", "s2"]);
  });

  it("a like changes the query key, so the rows are asked again", () => {
    expect(recommendationsKey("guest", ["a"], null)).not.toEqual(
      recommendationsKey("guest", ["a", "b"], null),
    );
    expect(recommendationsKey("buyer", ["a"], "women")[0]).toBe(
      "recommendations",
    );
  });
});

describe("the tabs of /favorites", () => {
  it("«Вподобане 18 з 50» is first on the page: the title, then the tabs, then the list", async () => {
    const { readFileSync } = await import("node:fs");
    const page = readFileSync(
      "src/features/favorites/FavoritesPage.tsx",
      "utf8",
    );
    const body = page.slice(page.indexOf("export function FavoritesPage()"));
    const title = body.indexOf("<SavedProductsTitle");
    expect(title).toBeGreaterThan(0);
    expect(title).toBeLessThan(body.indexOf("<FavoritesTabsView"));
    expect(body.indexOf("<FavoritesTabsView")).toBeLessThan(
      body.indexOf('role="tabpanel"'),
    );
    // The list does not draw a second title.
    expect(page).toMatch(/<SavedProducts[^/]*titleOutside/);
    const css = readFileSync(
      "src/features/favorites/FavoritesPage.module.css",
      "utf8",
    );
    // Right under the header's bar as «Кошик», no negative margins; the tabs 24px below.
    expect(css).toMatch(/\n\.page \{[^}]*padding-top: var\(--space-1\);/);
    expect(css).toMatch(/\n\.tabs \{[^}]*margin-top: var\(--space-3\);/);
    // Under the tabs one 16px for both panels, and the list adds none on top of it.
    expect(css).toMatch(/\n\.panel \{[^}]*padding-top: var\(--space-2\);/);
    const list = readFileSync(
      "src/shared/SavedProducts/SavedProducts.module.css",
      "utf8",
    );
    expect(list).toMatch(/\n\.page \{[^}]*padding-block: 0 var\(--space-4\);/);
    expect(css).not.toMatch(/margin[a-z-]*:\s*-|margin[a-z-]*:\s*calc\(-/);
  });

  it("«Обране · N» and «Для тебе» in a tablist; the selected one is in the Tab order", () => {
    const out = renderToString(
      <FavoritesTabsView tab="for-you" count={7} onSelect={noop} />,
    );
    expect(out).toContain('role="tablist"');
    expect(out.match(/role="tab"/g)).toHaveLength(2);
    expect(out).toContain("Обране · 7");
    expect(out).toMatch(
      /aria-selected="true" aria-controls="favorites-panel-for-you" tabindex="0"[^>]*>Для тебе/,
    );
    expect(out).toMatch(/aria-selected="false" tabindex="-1"[^>]*>Обране/);
  });

  it("two equal halves over a thin line; one thick underline slides under the selected one", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(
      "src/features/favorites/FavoritesPage.module.css",
      "utf8",
    );
    const rule = (selector: string) =>
      new RegExp(
        `\\n${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`,
      ).exec(css)?.[1] ?? "";
    expect(rule(".tabs")).toContain("grid-template-columns: 1fr 1fr");
    expect(rule(".tabs")).toContain("var(--favorites-tab-line)");
    expect(rule(".indicator")).toContain("width: 50%");
    expect(rule(".indicator")).toContain(
      "height: var(--favorites-tab-underline-width)",
    );
    // Thinner lines: a 2px underline over a 1px line in the light border colour.
    const tokens = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokens).toContain("--favorites-tab-underline-width: 2px;");
    expect(tokens).toContain("--favorites-tab-line: var(--color-border-warm);");
    expect(rule('.tabs[data-selected="for-you"] .indicator')).toContain(
      "transform: translateX(100%)",
    );
    const tab = rule(".tab,\n.tab:hover:not(:disabled)");
    expect(tab).toContain("text-transform: uppercase");
    expect(tab).toContain("white-space: nowrap");
    expect(tab).toContain("border-radius: 0");
    expect(tab).toContain("background: transparent");
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{[^}]*\.indicator[^}]*transition: none/,
    );
    const out = renderToString(
      <FavoritesTabsView tab="for-you" count={18} onSelect={noop} />,
    );
    expect(out).toMatch(/role="tablist"[^>]*data-selected="for-you"/);
    expect(out).toMatch(
      /<span class="[^"]*" aria-hidden="true"><\/span><\/div>$/,
    );
  });

  it("arrows, Home and End move between the tabs (and the focus follows)", () => {
    const onSelect = vi.fn();
    const node = tree(
      <FavoritesTabsView tab="favorites" count={0} onSelect={onSelect} />,
    ) as ReactElement<AnyProps>;
    const onKeyDown = node.props.onKeyDown as (e: unknown) => void;
    const key = (k: string) => ({ key: k, preventDefault: noop });
    onKeyDown(key("ArrowRight"));
    onKeyDown(key("End"));
    onKeyDown(key("a"));
    expect(onSelect.mock.calls).toEqual([
      ["for-you", true],
      ["for-you", true],
    ]);
    expect(tabAfterKey("ArrowLeft", "favorites")).toBe("for-you");
    expect(tabAfterKey("Home", "for-you")).toBe("favorites");
  });

  it("the tab lives in the URL: ?tab=for-you, «Обране» has none", () => {
    const params = new URLSearchParams("gender=women&page=2");
    const forYou = withTab(params, "for-you");
    expect(forYou.toString()).toBe("gender=women&tab=for-you");
    expect(tabOf(forYou)).toBe("for-you");
    expect(withTab(forYou, "favorites").toString()).toBe("gender=women");
    expect(tabOf(new URLSearchParams("tab=x"))).toBe("favorites");
  });
});
