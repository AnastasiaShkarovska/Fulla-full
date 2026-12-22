import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import type { FeedCard, ProductSize } from "../../api/types";
import { CatalogTile } from "../../features/catalog/CatalogTile";
import { SwipeCard } from "../../features/feed/SwipeCard";
import { productCardTexts as t } from "../messages";
import { withCurrentDetails, type SavedProduct } from "../productLists";
import { ProductModalView } from "../SavedProducts/ProductModal";
import {
  LOW_STOCK_QUANTITY,
  lowStockQuantity,
  sizesInStock,
  stockHint,
  sizeKey,
  fewSizesInStock,
  uniqueSizes,
} from "../sizes";
import { ProductCard } from "./ProductCard";
import { fitSizes, SizeRowView } from "./SizeRow";

const size = (label: string, available = true): ProductSize => ({
  label,
  available,
});

const base: FeedCard = {
  id: "p1",
  name: "Сукня льняна",
  brandName: "Бренд А",
  priceUah: 2400,
  photoUrl: "https://example.com/a.jpg",
  productUrl: "https://brand-a.example/dress",
};

/** 2 sizes in stock out of 4, written out of order. */
const fewCard: FeedCard = {
  ...base,
  sizes: [size("XL"), size("s", false), size("M"), size("L", false)],
};

/** The front side of a rendered card (the back is rendered too, hidden). */
function front(html: string): string {
  const back = html.search(/class="[^"]*_back[^a-zA-Z]/);
  return back < 0 ? html : html.slice(0, back);
}

function back(html: string): string {
  const start = html.search(/class="[^"]*_back[^a-zA-Z]/);
  return start < 0 ? "" : html.slice(start);
}

const card = (value: FeedCard) => renderToString(<ProductCard card={value} />);

describe("stockHint", () => {
  it("no sizes (brand-made cards) → null", () => {
    expect(stockHint(undefined)).toBeNull();
    expect(stockHint([])).toBeNull();
  });

  it("any size in stock → null: the number of sizes left is never a stock hint", () => {
    for (const count of [1, 2, 3, 4]) {
      const sizes = ["S", "M", "L", "XL"].map((label, index) =>
        size(label, index < count),
      );
      expect(stockHint([...sizes, size("XXL", false)])).toBeNull();
    }
    // the same size written twice
    expect(stockHint([size("m"), size("M "), size("XXL", false)])).toBeNull();
  });

  it("all sold out → none", () => {
    expect(stockHint([size("S", false), size("M", false)])).toEqual({
      kind: "none",
    });
  });
});

describe("size texts", () => {
  it("has no «Залишилось N розміри» any more", () => {
    expect(t).not.toHaveProperty("stockFew");
    expect(t.stockNone).toBe("Немає в наявності");
  });
});

/** The circles of a rendered row: the visible list (not the measuring copy). */
function circles(html: string): { label: string; items: string[] } | null {
  const match = html.match(
    /<ul[^>]*aria-label="(Доступні розміри[^"]*)"[^>]*>(.*?)<\/ul>/,
  );
  if (!match) return null;
  return {
    label: match[1] ?? "",
    // the circles and the «+N» / «−» button inside its <li>
    items: [
      ...(match[2] ?? "").matchAll(
        /<(?:li|button)[^>]*>([^<]+)<\/(?:li|button)>/g,
      ),
    ].map((item) => item[1] ?? ""),
  };
}

type ButtonProps = {
  onClick: (event: { stopPropagation: () => void }) => void;
  children?: ReactNode;
};

/** The «+N» button in a rendered element tree (no DOM). */
function findMore(node: ReactNode): ReactElement<ButtonProps> | undefined {
  if (Array.isArray(node)) {
    for (const child of node as ReactNode[]) {
      const found = findMore(child);
      if (found) return found;
    }
    return undefined;
  }
  if (!isValidElement<ButtonProps>(node)) return undefined;
  if (node.type === "button") return node;
  return findMore(node.props.children);
}

/** The old aggregate red count over the size row (removed: it counted sizes, not items). */
const COUNT = /class="[^"]*_count[^"]*"[^>]*aria-hidden="true"/;

describe("the front side: every size as circles, sold-out ones struck through", () => {
  it("shows every size in the filter's order, sold-out ones included", () => {
    const row = circles(front(card(fewCard)));
    // Shown as the filter writes them: «s» from the source → «S».
    expect(row?.items).toEqual(["S", "M", "L", "XL"]);
  });

  it("marks sold-out circles for the grey strikethrough and names them for screen readers", () => {
    const html = front(card(fewCard));
    const visible =
      html.match(
        /<ul[^>]*aria-label="Доступні розміри[^"]*"[^>]*>(.*?)<\/ul>/,
      )?.[1] ?? "";
    expect(visible).toMatch(
      /<li[^>]*data-available="false"[^>]*aria-label="S — немає в наявності"[^>]*>S<\/li>/,
    );
    expect(visible).toMatch(
      /<li[^>]*data-available="false"[^>]*aria-label="L — немає в наявності"[^>]*>L<\/li>/,
    );
    expect(visible).toMatch(/<li[^>]*data-available="true"[^>]*>M<\/li>/);
    expect(visible).not.toMatch(/aria-label="M, /);
  });

  it("styles a sold-out circle like the back side's sold-out pill", () => {
    const css = readFileSync(
      "src/shared/ProductCard/SizeRow.module.css",
      "utf8",
    );
    const rule =
      css.match(/\.dot\[data-available="false"\]\s*{([^}]*)}/)?.[1] ?? "";
    expect(rule).toContain("border-color: var(--color-gray-border);");
    expect(rule).toContain("background-color: var(--color-offwhite);");
    expect(rule).toContain("color: var(--color-gray-text);");
    expect(rule).toContain("text-decoration: line-through;");
    expect(rule).not.toMatch(/border-width|padding|width/);
  });

  it("labels the group in words with the sizes in stock only: «Доступні розміри: M, XL.»", () => {
    expect(circles(front(card(fewCard)))?.label).toBe(
      "Доступні розміри: M, XL.",
    );
    expect(t.sizesInStockLabel(["S", "M", "L", "XL"])).toBe(
      "Доступні розміри: S, M, L, XL.",
    );
  });

  it.each([1, 2, 3, 4])(
    "%i in stock: no aggregate red count and no «Залишилось»",
    (count) => {
      const sizes = ["XS", "S", "M", "L"].map((label, index) =>
        size(label, index < count),
      );
      const html = front(card({ ...base, sizes }));
      expect(circles(html)?.items).toEqual(["XS", "S", "M", "L"]);
      expect(html).not.toMatch(COUNT);
      expect(html).not.toMatch(/Залишил(ось|ся)/);
    },
  );

  it("all sold out: the struck-through circles and one grey line «Немає в наявності» under them", () => {
    const html = front(
      card({ ...base, sizes: [size("S", false), size("M", false)] }),
    );
    expect(circles(html)?.items).toEqual(["S", "M"]);
    expect(html).toMatch(
      /<p[^>]*_availability[^>]*data-kind="none"[^>]*>Немає в наявності<\/p>/,
    );
    // Said once, under the row — never next to each circle.
    expect(html.split("Немає в наявності<")).toHaveLength(2);
  });

  it("shows nothing for a card without sizes", () => {
    const html = card(base);
    expect(html).not.toContain("Доступні розміри");
    expect(html).not.toContain("_availability");
  });

  it("nothing about stock is on the photo any more", () => {
    for (const html of [
      card(fewCard),
      card({ ...base, sizes: [size("S", false)] }),
    ]) {
      expect(html).not.toContain("_badge");
      expect(html).not.toMatch(/>Залишил(ось|ся) \d/);
    }
  });

  it("the circles are not buttons: the swipe goes through them", () => {
    const css = readFileSync(
      "src/shared/ProductCard/SizeRow.module.css",
      "utf8",
    );
    expect(front(card(fewCard))).not.toMatch(/<button[^>]*>M</);
    expect(css).toMatch(/\.list,\s*\.measure\s*{[^}]*flex-wrap: nowrap/);
    expect(css).not.toMatch(/\.(dot|list|row)[^{]*{[^}]*pointer-events/);
  });

  it("shows the colour next to the name; material and description stay on the back", () => {
    const html = front(
      card({
        ...fewCard,
        colors: [{ name: "Молочний", hex: "#f5f0e6" }],
        material: "100% льон",
        description: "Вільний крій",
      }),
    );
    // The open card: the brand above the name, the colours under the name.
    expect(html).toMatch(
      /_brandTop_[\s\S]*?<\/div><h2[^>]*>Сукня льняна<\/h2><ul[^>]*_colors[^>]*aria-label="Колір"[^>]*><li[^>]*_color[^>]*><span[^>]*_colorSwatch[^>]*><\/span>Молочний<\/li>/,
    );
    expect(html).not.toContain("100% льон");
    expect(html).not.toContain("Вільний крій");
  });

  it("the open card's panel: brand, name, colours, a line, «Розміри» with the circles, the price last", () => {
    const html = front(
      card({ ...fewCard, colors: [{ name: "Молочний", hex: "#f5f0e6" }] }),
    );
    expect(html).toMatch(
      /_brandTop_[\s\S]*<h2[^>]*_name_[\s\S]*_colors_[\s\S]*_divider_[^>]*aria-hidden="true"[\s\S]*_sizesBlock_[^>]*><p[^>]*_sizesLabel_[^>]*aria-hidden="true">Розміри<\/p>[\s\S]*_price_[^>]*>[^<]*грн<\/p>(?![\s\S]*_sizesBlock_)/,
    );
  });
});

describe("«+N» when the circles do not fit in one line", () => {
  it("fitSizes keeps all when they fit, else leaves room for «+N»", () => {
    expect(fitSizes([30, 30, 30], 4, 200, 30)).toBe(3);
    // 30+4+30 = 64 fits with «+N» (30+4): 98 ≤ 100; a third would need 132
    expect(fitSizes([30, 30, 30, 30], 4, 100, 30)).toBe(2);
    expect(fitSizes([120], 4, 100, 30)).toBe(0);
  });

  it("shows the first circles and «+3»", () => {
    const sizes = sizesInStock(
      ["XL", "XS", "L", "S", "M"].map((label) => size(label)),
    );
    const html = renderToString(
      <SizeRowView sizes={sizes} visible={2} variant="card" />,
    );
    const row = circles(html);
    expect(row?.items).toEqual(["XS", "S", "+3"]);
    expect(html).toMatch(
      /<button[^>]*type="button"[^>]*aria-expanded="false"[^>]*aria-label="Показати ще 3 розміри"[^>]*data-no-swipe=""[^>]*>\+3<\/button>/,
    );
    // the label still names every size in stock
    expect(row?.label).toBe("Доступні розміри: XS, S, M, L, XL.");
  });

  it("counts sold-out sizes in «+N» on the card; the label still names only those in stock", () => {
    const html = renderToString(
      <SizeRowView
        sizes={uniqueSizes(fewCard.sizes ?? [])}
        visible={2}
        variant="card"
      />,
    );
    const row = circles(html);
    expect(row?.items).toEqual(["S", "M", "+2"]);
    expect(row?.label).toBe("Доступні розміри: M, XL.");
    // the measuring copy carries the same marks, so it measures the same circles
    expect(html).toMatch(
      /<ul[^>]*aria-hidden="true"[^>]*>.*<li[^>]*data-available="false"[^>]*>L<\/li>/,
    );
  });

  it("«+N» pressed: every circle, wrapping, and «−» folds them back (aria-expanded)", () => {
    const sizes = uniqueSizes(
      ["XL", "XS", "L", "S", "M"].map((label) => size(label, label !== "XL")),
    );
    const props = { sizes, hint: null, visible: 2, variant: "card" as const };
    const folded = renderToString(<SizeRowView {...props} />);
    expect(circles(folded)?.items).toEqual(["XS", "S", "+3"]);
    expect(folded).toContain('data-expanded="false"');

    const open = renderToString(<SizeRowView {...props} expanded />);
    expect(circles(open)?.items).toEqual(["XS", "S", "M", "L", "XL", "−"]);
    expect(open).toContain('data-expanded="true"');
    expect(open).toMatch(
      /<button[^>]*aria-expanded="true"[^>]*aria-label="Згорнути розміри"[^>]*>−<\/button>/,
    );
    expect(open).toMatch(
      /<li[^>]*data-available="false"[^>]*aria-label="XL — немає в наявності"[^>]*>XL<\/li>/,
    );

    // the click toggles and goes no further (no flip, no «open product»)
    const onToggle = vi.fn();
    const stopPropagation = vi.fn();
    const tree = SizeRowView({ ...props, onToggle });
    const button = findMore(tree);
    button?.props.onClick({ stopPropagation });
    expect(onToggle).toHaveBeenCalledOnce();
    expect(stopPropagation).toHaveBeenCalledOnce();
  });

  it("wraps onto more lines only when expanded; the button sits above the tile's «open» layer", () => {
    const css = readFileSync(
      "src/shared/ProductCard/SizeRow.module.css",
      "utf8",
    );
    expect(css).toMatch(
      /\.row\[data-expanded="true"\] \.list\s*{[^}]*flex-wrap: wrap/,
    );
    expect(css).toMatch(/\.row \.more,[^{]*{[^}]*z-index: 2/);
  });

  it("shows no «+N» when everything fits", () => {
    const html = renderToString(
      <SizeRowView sizes={[size("S")]} visible={1} variant="tile" />,
    );
    expect(circles(html)?.items).toEqual(["S"]);
  });
});

describe("the back side", () => {
  it("lists every size in the front's style: circles, sold-out ones struck through, no text beside them", () => {
    const html = back(card(fewCard));
    expect(html).toMatch(/<h3[^>]*>Розміри<\/h3>/);
    expect(circles(html)?.items).toEqual(["S", "M", "L", "XL"]);
    expect(html).toMatch(
      /<li[^>]*data-available="false"[^>]*aria-label="L — немає в наявності"[^>]*>L<\/li>/,
    );
    expect(html).not.toContain(">Немає в наявності<");
    expect(html).toContain("Лише 2 розміри в наявності");
  });

  it("shows colour, material and description only when they exist", () => {
    const full = back(
      card({
        ...base,
        colors: [{ name: "Молочний", hex: "#f5f0e6" }],
        material: "100% льон",
        description: "Вільний крій",
      }),
    );
    // The colour under the name (left column); the brand, then material and description in
    // the right column, past the line.
    expect(full).toMatch(
      /<h2[^>]*>Сукня льняна<\/h2><div class="[^"]*_backLeft_[^"]*"><div class="[^"]*_backColors_[^"]*"><ul[^>]*_colors[^>]*>.*Молочний/,
    );
    expect(full).toMatch(
      /_backSideCol_[^"]*"><div class="[^"]*_backBrand_[\s\S]*?<\/div><div class="[^"]*_backRight_/,
    );
    expect(full).toMatch(
      /_backRight_[^"]*"><section[^>]*><h3[^>]*>Матеріал<\/h3><p[^>]*>100% льон/,
    );
    expect(full).toMatch(/<h3[^>]*>Опис<\/h3><p[^>]*>Вільний крій/);

    const bare = back(card(base));
    for (const title of ["Розміри", "Матеріал", "Опис"]) {
      expect(bare).not.toContain(`>${title}</h3>`);
    }
    expect(bare).not.toContain("_colors");
    expect(bare).not.toContain("_backRight_");
    expect(bare).toContain(">2400 грн</p>");
    expect(bare).toContain(t.noDetails);
  });
});

/** The size circles of fewCard (M and XL in stock), with no aggregate red count anywhere. */
function hasSizesWithoutCount(html: string): boolean {
  return (
    circles(html)?.label === "Доступні розміри: M, XL." &&
    !COUNT.test(html) &&
    !/Залишил(ось|ся)/.test(html)
  );
}

describe("the tile's front: layout", () => {
  const css = readFileSync(
    "src/shared/ProductCard/ProductCard.module.css",
    "utf8",
  );
  const sizeCss = readFileSync(
    "src/shared/ProductCard/SizeRow.module.css",
    "utf8",
  );
  const tokens = readFileSync("src/shared/tokens.css", "utf8");

  it("the name centred, the brand ~20px under the colour, the sizes ~14px under the brand, on the left", () => {
    expect(css).toMatch(
      /\.card\[data-layout="tile"\] \.front \.name \{\s*text-align: center;/,
    );
    expect(css).toMatch(
      /\.card\[data-layout="tile"\] \.front \.tileBrand \{[^}]*margin-top: 20px;/,
    );
    expect(css).toMatch(
      /\.card\[data-layout="tile"\] \.front \.tileBrand \+ \* \{\s*margin-top: 14px;/,
    );
    expect(sizeCss).toMatch(
      /\.row\[data-variant="tile"\] \{[^}]*justify-content: flex-start;/,
    );
    expect(tokens).toMatch(/--size-dot-tile: 2\.125rem;/);
    expect(sizeCss).toMatch(
      /\.row\[data-variant="tile"\] \.more \{\s*font-size: 0\.8125rem;/,
    );
  });

  it("the line and the price pressed to the bottom: on one level across a row; the price 26px, 900", () => {
    expect(css).toMatch(
      /\.card\[data-layout="tile"\] \.front \.tileFoot \{\s*margin-top: auto;\s*padding-top: 26px;/,
    );
    expect(css).toMatch(
      /\.card\[data-layout="tile"\] \.front \.tileFoot \.price \{\s*padding-top: 14px;\s*border-top: var\(--border-width\) solid var\(--color-gray-border\);\s*font-size: 26px;\s*font-weight: 900;/,
    );
  });
});

describe("the sizes are everywhere the product is, never with an aggregate count", () => {
  it("on the catalogue tile, under the brand, with the line and the price at the bottom", () => {
    const html = renderToString(
      <MemoryRouter>
        <CatalogTile card={fewCard} isFavorite={false} index={0} />
      </MemoryRouter>,
    );
    expect(hasSizesWithoutCount(html)).toBe(true);
    expect(html).toMatch(
      /_tileBrand_[\s\S]*?<\/div><\/div><div[^>]*data-variant="tile"[\s\S]*?<div class="[^"]*_tileFoot_[^"]*"><p[^>]*_price[^>]*>2400 грн<\/p><\/div><\/div>/,
    );
    expect(html).not.toContain("Залишилось 2 розміри</");
  });

  it("on the catalogue tile: every size, sold-out ones grey and struck through (like the card)", () => {
    const html = renderToString(
      <MemoryRouter>
        <CatalogTile card={fewCard} isFavorite={false} index={0} />
      </MemoryRouter>,
    );
    expect(circles(html)?.items).toEqual(["S", "M", "L", "XL"]);
    expect(html).toMatch(
      /<li[^>]*data-available="false"[^>]*aria-label="L — немає в наявності"[^>]*>L<\/li>/,
    );
    // the group's label still names only the sizes that can be ordered
    expect(circles(html)?.label).toBe("Доступні розміри: M, XL.");
  });

  it("on the catalogue tile of a brand card: just the price, no sizes", () => {
    const html = renderToString(
      <MemoryRouter>
        <CatalogTile card={base} isFavorite={false} index={0} />
      </MemoryRouter>,
    );
    expect(html).toContain(">2400 грн</p>");
    expect(html).not.toContain("Доступні розміри");
  });

  it("on the swipe card", () => {
    const html = renderToString(
      <SwipeCard
        card={fewCard}
        exit={null}
        onSwipe={() => true}
        onExited={() => {}}
        flipped={false}
        onFlippedChange={() => {}}
      />,
    );
    expect(hasSizesWithoutCount(front(html))).toBe(true);
  });

  it("in the full card of the modal", () => {
    const html = renderToString(
      <ProductModalView
        product={fewCard}
        onClose={() => {}}
        titleId="t"
        reduceMotion
      />,
    );
    expect(hasSizesWithoutCount(html)).toBe(true);
  });

  it("no «Наявність на сайті бренду може змінитися» on any side, with any number of sizes", () => {
    const modal = (product: FeedCard) =>
      renderToString(
        <ProductModalView
          product={product}
          onClose={() => {}}
          titleId="t"
          reduceMotion
        />,
      );
    const note = "Наявність на сайті бренду може змінитися";
    expect(Object.values(t)).not.toContain(note);
    expect(modal(stockCard)).not.toContain(note);
    // Two sizes in stock: «Лише 2 розміри в наявності», as before.
    expect(modal(fewCard)).not.toContain(note);
    expect(modal(fewCard)).toContain("Лише 2 розміри в наявності");
    expect(modal(base)).not.toContain(note);
    expect(renderToString(<ProductCard card={stockCard} />)).not.toContain(
      note,
    );
  });
});

describe("withCurrentDetails («Вподобане» takes sizes from the feed)", () => {
  const saved: SavedProduct = {
    id: base.id,
    name: base.name,
    brandName: base.brandName,
    priceUah: base.priceUah,
    photoUrl: base.photoUrl,
    productUrl: base.productUrl,
  };

  it("adds the current details of the same product", () => {
    expect(withCurrentDetails([saved], [fewCard])).toEqual([
      { ...saved, sizes: fewCard.sizes },
    ]);
  });

  it("keeps a product that is no longer in the feed as it was", () => {
    expect(withCurrentDetails([saved], [])).toEqual([saved]);
    expect(withCurrentDetails([saved], undefined)).toEqual([saved]);
  });
});

describe("the photo of the card", () => {
  const css = readFileSync(
    "src/shared/ProductCard/ProductCard.module.css",
    "utf8",
  );

  it("shows the whole photo, centred, on neutral bands", () => {
    expect(css).toMatch(/\.photo\s*{[^}]*object-fit: contain;/);
    expect(css).toMatch(/\.photo\s*{[^}]*object-position: center;/);
    expect(css).toMatch(
      /\.photoBox\s*{[^}]*background-color: var\(--color-offwhite\);/,
    );
  });

  it("the tile keeps the catalogue's 3:4 crop", () => {
    expect(css).toMatch(
      /\.card\[data-layout="tile"\] \.photo\s*{\s*object-fit: cover;\s*}/,
    );
  });

  it("the open card has no empty bands: its photo column follows the photo, up to 65%", () => {
    expect(css).toMatch(
      /\.card\[data-layout="full"\] \.front \.photo\s*{\s*object-fit: cover;\s*object-position: center top;\s*}/,
    );
    expect(css).toMatch(
      /\.card\[data-layout="full"\] \.front \.photoArea\s*{[^}]*max-width: 65%;/,
    );
    expect(css).toMatch(
      /\.card\[data-layout="full"\] \.front \.photo\s*{[^}]*width: auto;[^}]*height: 100%;/,
    );
    expect(css.match(/object-fit: cover/g)).toHaveLength(2);
  });
});

describe("uniqueSizes (the card's circles) and sizesInStock (the tile's)", () => {
  it("keeps every size once, in the filter's order, with its availability", () => {
    expect(uniqueSizes(fewCard.sizes ?? [])).toEqual([
      size("S", false),
      size("M"),
      size("L", false),
      size("XL"),
    ]);
  });

  it("a size is in stock when any spelling is; it is shown as the filter writes it", () => {
    const sizes = [
      size("M", false),
      size("m"),
      size("2XL", false),
      size("XXL", false),
    ];
    expect(uniqueSizes(sizes)).toEqual([size("M"), size("XXL", false)]);
    expect(sizesInStock(sizes)).toEqual([size("M")]);
  });

  it("drops empty labels and returns nothing for no sizes", () => {
    expect(uniqueSizes([size(" "), size("S", false)])).toEqual([
      size("S", false),
    ]);
    expect(uniqueSizes([])).toEqual([]);
  });

  it("sizesInStock is uniqueSizes without the sold-out ones", () => {
    const sizes = [size("XL"), size("s", false), size("M"), size("m", false)];
    expect(sizesInStock(sizes)).toEqual(
      uniqueSizes(sizes).filter((item) => item.available),
    );
    expect(sizesInStock(sizes)).toEqual([size("M"), size("XL")]);
  });
});

// ---------- per-size quantities (api.md §2.2 `quantity`) ----------
// Test data only: these counts are made up for the tests, not real inventory.

const counted = (
  label: string,
  quantity: number,
  available = true,
): ProductSize => ({ label, available, quantity });

/** XS 15, S 4, M 2, L 1, XL 0: the team lead's example. */
const stockCard: FeedCard = {
  ...base,
  sizes: [
    counted("XS", 15),
    counted("S", 4),
    counted("M", 2),
    counted("L", 1),
    counted("XL", 0, false),
  ],
};

/** The size circles of the visible row: label, availability, badge, screen-reader label. */
function dots(html: string) {
  const list =
    html.match(
      /<ul[^>]*aria-label="Доступні розміри[^"]*"[^>]*>(.*?)<\/ul>/,
    )?.[1] ?? "";
  return [...list.matchAll(/<li([^>]*_dot[^>]*)>(.*?)<\/li>/g)].map(
    ([, attrs = "", inner = ""]) => ({
      label: inner.replace(/<span.*$/, ""),
      available: /data-available="true"/.test(attrs),
      badge: inner.match(/<span[^>]*_badge[^>]*>(\d+)<\/span>/)?.[1] ?? null,
      aria: attrs.match(/aria-label="([^"]*)"/)?.[1] ?? null,
    }),
  );
}

describe("lowStockQuantity: the number on a size's own badge (1–2 items left)", () => {
  it.each([
    [5, null],
    [4, null],
    [3, null],
    [2, 2],
    [1, 1],
  ])("quantity %i → badge %s", (quantity, badge) => {
    expect(LOW_STOCK_QUANTITY).toBe(2);
    expect(lowStockQuantity(counted("M", quantity))).toBe(badge);
  });

  it("quantity 0 → no badge (the size is sold out)", () => {
    expect(lowStockQuantity(counted("M", 0, false))).toBeNull();
    // even if a source said available with 0 items
    expect(lowStockQuantity(counted("M", 0, true))).toBeNull();
  });

  it("unknown quantity → no badge, available or not; never treated as 0", () => {
    expect(lowStockQuantity(size("M"))).toBeNull();
    expect(lowStockQuantity(size("M", false))).toBeNull();
  });

  it("an unavailable size or a count that is not a whole number → no badge", () => {
    expect(lowStockQuantity(counted("M", 2, false))).toBeNull();
    expect(lowStockQuantity(counted("M", 1.5))).toBeNull();
    expect(lowStockQuantity(counted("M", -1))).toBeNull();
  });
});

describe("uniqueSizes keeps a count only when it is reliable", () => {
  it("keeps the count of a size written once, composites included", () => {
    expect(
      uniqueSizes([counted("M/L", 2), counted("XS/S", 4), size("L")]),
    ).toEqual([size("L"), counted("XS/S", 4), counted("M/L", 2)]);
  });

  it("never adds up or picks the counts of a size written twice", () => {
    const merged = uniqueSizes([counted("XXL", 3), counted("2xl", 1)]);
    expect(merged).toEqual([{ label: "XXL", available: true }]);
    expect(lowStockQuantity(merged[0] ?? size("XXL"))).toBeNull();
  });

  it("a size with 0 items is sold out (grey, struck through), keeping the known 0", () => {
    expect(uniqueSizes([counted("M", 0, true)])).toEqual([
      { label: "M", available: false, quantity: 0 },
    ]);
    expect(sizesInStock([counted("M", 0, true), size("L")])).toEqual([
      size("L"),
    ]);
  });
});

describe("the front side: a badge on each size with 1–2 items left", () => {
  it("XS 15 · S 4 · M 2 · L 1 · XL 0: badges on M and L only, XL struck through", () => {
    expect(dots(front(card(stockCard)))).toEqual([
      { label: "XS", available: true, badge: null, aria: null },
      { label: "S", available: true, badge: null, aria: null },
      { label: "M", available: true, badge: "2", aria: "M, залишилось 2 шт." },
      { label: "L", available: true, badge: "1", aria: "L, залишилось 1 шт." },
      {
        label: "XL",
        available: false,
        badge: null,
        aria: "XL — немає в наявності",
      },
    ]);
  });

  it("puts each badge inside its own circle, hidden from screen readers", () => {
    const html = front(card(stockCard));
    expect(html).toMatch(
      /<li[^>]*_dot[^>]*aria-label="M, залишилось 2 шт."[^>]*>M<span[^>]*_badge[^>]*aria-hidden="true"[^>]*>2<\/span><span[^>]*_tip[^>]*>Залишилось 2 шт\.<\/span><\/li>/,
    );
    expect(html).toMatch(/data-badges="true"/);
  });

  it("without counts (every source but One By One): no badges, as before", () => {
    const html = front(card(fewCard));
    expect(dots(html).map((dot) => dot.badge)).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(html).toMatch(/data-badges="false"/);
    expect(html).not.toContain("_badge");
  });

  it("keeps sold-out sizes grey and struck through next to badges", () => {
    const html = front(card(stockCard));
    expect(html).toMatch(
      /<li[^>]*data-available="false"[^>]*aria-label="XL — немає в наявності"[^>]*>XL<\/li>/,
    );
  });

  it("a composite size gets its own badge", () => {
    const html = front(card({ ...base, sizes: [counted("XS/S", 2)] }));
    expect(dots(html)).toEqual([
      {
        label: "XS/S",
        available: true,
        badge: "2",
        aria: "XS/S, залишилось 2 шт.",
      },
    ]);
  });

  it("a low-stock circle says «Залишилось 1 шт.» on hover, focus and a tap, and a tap never flips the card", () => {
    const html = front(card(stockCard));
    const l =
      html.match(/<li[^>]*aria-label="L, залишилось 1 шт."[^>]*>/)?.[0] ?? "";
    expect(l).toContain('tabindex="0"');
    expect(l).toContain('title="Залишилось 1 шт."');
    expect(l).toContain("data-no-flip");
    expect(html).toMatch(
      /_tip[^>]*aria-hidden="true"[^>]*>Залишилось 1 шт\.<\/span>/,
    );
    // 3 and more, or an unknown count: a plain circle, nothing to hover.
    const s4 = html.match(/<li[^>]*>S<\/li>/)?.[0] ?? "";
    expect(s4).not.toContain("tabindex");
    expect(s4).not.toContain("title=");
  });

  it("never brings back the aggregate count", () => {
    const html = front(card(stockCard));
    expect(html).not.toMatch(COUNT);
    expect(circles(html)?.label).toBe("Доступні розміри: XS, S, M, L.");
  });

  it("the catalogue tile shows the same badges, and the sold-out size struck through", () => {
    const html = renderToString(
      <MemoryRouter>
        <CatalogTile card={stockCard} isFavorite={false} index={0} />
      </MemoryRouter>,
    );
    expect(dots(html).map((dot) => [dot.label, dot.badge])).toEqual([
      ["XS", null],
      ["S", null],
      ["M", "2"],
      ["L", "1"],
      ["XL", null],
    ]);
    expect(dots(html).at(-1)?.available).toBe(false);
  });
});

describe("the back side: the same badges, no «Залишилось мало: …» line", () => {
  it("the front's circles and badges for 1–2, the sold-out size struck through; no summary line", () => {
    const html = back(card(stockCard));
    expect(dots(html).map((dot) => [dot.label, dot.badge])).toEqual([
      ["XS", null],
      ["S", null],
      ["M", "2"],
      ["L", "1"],
      ["XL", null],
    ]);
    expect(dots(html).at(-1)?.available).toBe(false);
    expect(html).not.toContain(">Немає в наявності<");
    expect(html).not.toContain("Залишилось мало");
  });

  it("several sizes with the same count: only their badges, no «Залишилось мало» line", () => {
    const html = back(
      card({
        ...base,
        sizes: [
          counted("XS", 1),
          counted("S", 1),
          counted("M", 1),
          counted("XXL", 9),
          size("L"),
        ],
      }),
    );
    expect(html).not.toContain("Залишилось мало");
    expect(
      dots(html)
        .filter((dot) => dot.badge !== null)
        .map((dot) => [dot.label, dot.badge]),
    ).toEqual([
      ["XS", "1"],
      ["S", "1"],
      ["M", "1"],
    ]);
  });

  it("no counts, or only 3 and more: no «Залишилось мало» line", () => {
    expect(back(card(fewCard))).not.toContain("Залишилось мало");
    expect(
      back(card({ ...base, sizes: [counted("S", 3), counted("M", 12)] })),
    ).not.toContain("Залишилось мало");
  });

  it("lists a size written twice once, without a count", () => {
    const html = back(
      card({ ...base, sizes: [counted("XXL", 3), counted("2XL", 1)] }),
    );
    expect(circles(html)?.items).toEqual(["XXL"]);
    expect(html).not.toContain("_badge");
    expect(html).not.toContain("Залишилось");
  });
});

describe("badge styles", () => {
  const row = readFileSync("src/shared/ProductCard/SizeRow.module.css", "utf8");
  const cardCss = readFileSync(
    "src/shared/ProductCard/ProductCard.module.css",
    "utf8",
  );

  it("anchors the badge to its own circle with the existing tokens", () => {
    expect(row).toMatch(/\.dot\s*{\s*position: relative;/);
    const badge = row.match(/\.badge\s*{([^}]*)}/)?.[1] ?? "";
    expect(badge).toContain("position: absolute;");
    // The restrained accent (olive), not the warning red.
    expect(badge).toContain("background-color: var(--color-low-stock);");
    expect(badge).toContain("color: var(--color-on-low-stock);");
    expect(badge).toContain("min-width: var(--size-count-badge);");
    // The back has no size pills of its own: it uses the same SizeRow.
    expect(cardCss).not.toContain("backSize");
  });

  it("widens the gap past the badge's overhang, so no badge covers a neighbour", () => {
    // overhang = badge / 3 = 6px; the gap with badges is --space-1 = 8px
    expect(row).toMatch(
      /\.row\[data-badges="true"\] \.list,\s*\.row\[data-badges="true"\] \.measure\s*{\s*gap: var\(--space-1\);/,
    );
    expect(row).toMatch(/top: calc\(var\(--size-count-badge\) \/ -3\);/);
  });
});

describe("the size order, not the source's order", () => {
  it("letters XXS … 6XL, then ranges by their first size, then numbers ascending", () => {
    const labels = [
      "XL",
      "M",
      "3XL",
      "xs",
      "L",
      "XXS",
      "S",
      "5XL",
      "XXL",
      "4XL",
      "6XL",
    ];
    expect(
      uniqueSizes(labels.map((label) => size(label))).map((s) => s.label),
    ).toEqual([
      "XXS",
      "XS",
      "S",
      "M",
      "L",
      "XL",
      "XXL",
      "3XL",
      "4XL",
      "5XL",
      "6XL",
    ]);
    expect(
      uniqueSizes(["44", "38", "42", "40"].map((label) => size(label))).map(
        (s) => s.label,
      ),
    ).toEqual(["38", "40", "42", "44"]);
    // Gepur's ranges (s-l, xl-3xl, 4xl-6xl) by their first size, not by name
    expect(
      uniqueSizes(["4XL-6XL", "S-L", "XL-3XL"].map((label) => size(label))).map(
        (s) => s.label,
      ),
    ).toEqual(["S-L", "XL-3XL", "4XL-6XL"]);
  });

  it("the shorts of Gepur on the card: L can be ordered, XS, S and M are struck through", () => {
    const html = renderToString(
      <SizeRowView
        sizes={uniqueSizes([
          size("L"),
          size("XS", false),
          size("M", false),
          size("S", false),
        ])}
        visible={4}
        variant="card"
      />,
    );
    expect(circles(html)?.items).toEqual(["XS", "S", "M", "L"]);
    for (const label of ["XS", "S", "M"]) {
      expect(html).toMatch(
        new RegExp(
          `<li[^>]*data-available="false"[^>]*aria-label="${label} — немає в наявності"[^>]*>${label}</li>`,
        ),
      );
    }
    expect(html).toMatch(/<li[^>]*data-available="true"[^>]*>L<\/li>/);
    expect(circles(html)?.label).toBe("Доступні розміри: L.");
  });
});

describe("one spelling of the sizes everywhere (the filter's)", () => {
  it("XXXL / XXXXL on the card are 3XL / 4XL like in the filter; 2XL is XXL; «universal» is One size", () => {
    expect(
      uniqueSizes([
        size("XXXL"),
        size("xxxxl"),
        size("2XL"),
        size("universal"),
      ]).map((s) => s.label),
    ).toEqual(["XXL", "3XL", "4XL", "One size"]);

    expect(sizeKey("2XL\\3XL")).toBe("XXL/3XL");
    expect(sizeKey("ОДИН РОЗМІР")).toBe("One size");
  });
});

describe("few sizes left: which ones, from availability only (fewSizesInStock)", () => {
  it("one size in stock → «Залишився лише розмір M»", () => {
    const sizes = [size("S", false), size("M"), size("L", false)];
    expect(fewSizesInStock(sizes)).toEqual({ kind: "one", label: "M" });
    const html = front(card({ ...base, sizes }));
    expect(html).toMatch(
      /_availability[^>]*data-kind="few"[^>]*>Залишився лише розмір M<\/p>/,
    );
    expect(html).not.toContain("Наявність на сайті бренду може змінитися");
  });

  it("two sizes in stock → «Лише 2 розміри в наявності»", () => {
    const sizes = [size("S"), size("M", false), size("XL")];
    expect(fewSizesInStock(sizes)).toEqual({ kind: "few", count: 2 });
    expect(front(card({ ...base, sizes }))).toContain(
      "Лише 2 розміри в наявності",
    );
    expect(t.fewSizesLeft(2)).toBe("Лише 2 розміри в наявності");
  });

  it("many sizes in stock, none, or no sizes → no such note", () => {
    expect(fewSizesInStock([size("S"), size("M"), size("L")])).toBeNull();
    expect(fewSizesInStock([size("S", false), size("M", false)])).toBeNull();
    expect(fewSizesInStock([])).toBeNull();
    expect(fewSizesInStock(undefined)).toBeNull();
    const html = front(
      card({ ...base, sizes: [size("S"), size("M"), size("L")] }),
    );
    expect(html).not.toContain("_availability");
  });

  it("a size written twice counts once; a stated 0 is not in stock", () => {
    expect(fewSizesInStock([size("M"), size("m"), counted("L", 0)])).toEqual({
      kind: "one",
      label: "M",
    });
  });

  it("a known count keeps its badge next to the note; an unknown count never becomes «N шт.»", () => {
    // Known (the source stated it): the badge «1» and «Залишилось 1 шт.» as before.
    const known = front(
      card({ ...base, sizes: [counted("M", 1), size("L", false)] }),
    );
    expect(known).toContain("Залишився лише розмір M");
    expect(known).toMatch(/_badge[^>]*>1<\/span>/);
    // Unknown (most imported cards): only which size is left, no number anywhere.
    const unknown = front(
      card({ ...base, sizes: [size("M"), size("L", false)] }),
    );
    expect(unknown).toContain("Залишився лише розмір M");
    expect(unknown).not.toContain("_badge");
    expect(unknown).not.toMatch(/\d+ шт\./);
  });

  it("the note uses the accent colour, small, not red", () => {
    const css = readFileSync(
      "src/shared/ProductCard/ProductCard.module.css",
      "utf8",
    );
    const rule = css.match(/\.availability\s*{([^}]*)}/)?.[1] ?? "";
    expect(rule).toContain("color: var(--color-accent);");
    expect(rule).toContain("font-size: var(--font-size-xs);");
    expect(rule).not.toMatch(/danger|background/);
  });
});
