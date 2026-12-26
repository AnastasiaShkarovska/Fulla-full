import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { BrandSummary, StylePreferences } from "../../api/types";
import { styleTexts as t } from "../../shared/messages";
import { EMPTY_STYLE } from "../../shared/style/stylePreferences";
import type { RankableCard } from "../../shared/style/styleRanking";
import { brandKey } from "../catalog/catalog";
import { outfitOf } from "./styleArt";
import { StylePageView, type StylePageViewProps } from "./StylePage";
import {
  chosenChips,
  colorState,
  hasUnsavedChanges,
  liftedCount,
  nextColorChoice,
} from "./stylePageModel";

// /account/style «Налаштуй стрічку під себе» as a panel with a summary.

const prefs = (patch: Partial<StylePreferences> = {}): StylePreferences => ({
  ...EMPTY_STYLE,
  ...patch,
});

const BRANDS: BrandSummary[] = [
  {
    key: "andre tan",
    name: "Andre Tan",
    logoUrl: "https://x.ua/at.png",
    productCount: 3,
  },
  { key: "bevza(demo)", name: "Bevza(demo)", logoUrl: null, productCount: 2 },
  {
    key: "gepur",
    name: "Gepur",
    logoUrl: "https://x.ua/gepur.png",
    productCount: 5,
    logoBackground: "#ffcfd6",
  },
];

function page(props: Partial<StylePageViewProps> = {}): string {
  return renderToString(
    <MemoryRouter>
      <StylePageView
        brands={BRANDS}
        draft={prefs()}
        count={null}
        dirty={false}
        status="idle"
        loggedIn
        onChange={() => {}}
        onSave={() => {}}
        onReset={() => {}}
        {...props}
      />
    </MemoryRouter>,
  );
}

/** A text as renderToString writes it (the apostrophe as &#x27;). */
const escaped = (text: string) => text.replace(/'/g, "&#x27;");

describe("colours: one row, three states by tap", () => {
  it("neutral → «люблю» → «не люблю» → neutral, in the same liked / disliked lists", () => {
    let p = prefs();
    expect(colorState(p, "black")).toBe("neutral");
    p = nextColorChoice(p, "black");
    expect(p.colors).toEqual(["black"]);
    expect(p.dislikedColors).toEqual([]);
    expect(colorState(p, "black")).toBe("liked");
    p = nextColorChoice(p, "black");
    expect(p.colors).toEqual([]);
    expect(p.dislikedColors).toEqual(["black"]);
    expect(colorState(p, "black")).toBe("disliked");
    p = nextColorChoice(p, "black");
    expect(p.colors).toEqual([]);
    expect(p.dislikedColors).toEqual([]);
    expect(colorState(p, "black")).toBe("neutral");
  });

  it("other colours keep their state", () => {
    const p = nextColorChoice(
      prefs({ colors: ["white"], dislikedColors: ["pink"] }),
      "black",
    );
    expect(p.colors).toEqual(["white", "black"]);
    expect(p.dislikedColors).toEqual(["pink"]);
  });

  it("each circle is a button named with its state; no «Люблю» / «Не люблю» rows", () => {
    const html = page({
      draft: prefs({ colors: ["black"], dislikedColors: ["pink"] }),
    });
    expect(html).toContain('aria-label="Чорний: люблю"');
    expect(html).toContain('aria-label="Рожевий: не люблю"');
    expect(html).toContain('aria-label="Білий: без вибору"');
    expect(html).toContain(t.colorsHint);
    expect(html).not.toContain(`>${t.colorsLike}<`);
    expect(html).not.toContain(`>${t.colorsDislike}<`);
    expect(html.match(/data-color-state="liked"/g)).toHaveLength(1);
    expect(html.match(/data-color-state="disliked"/g)).toHaveLength(1);
  });
});

describe("brand tiles", () => {
  it("only the logo: the name in aria-label and the tooltip, never doubled beside it", () => {
    const html = page();
    const tiles =
      html.match(/<button[^>]*data-brand-tile=""[^>]*>[\s\S]*?<\/button>/g) ??
      [];
    expect(tiles).toHaveLength(3);
    const andre = tiles.find((tile) =>
      tile.includes('aria-label="Andre Tan"'),
    )!;
    expect(andre).toContain('title="Andre Tan"');
    expect(andre).toContain('src="https://x.ua/at.png"');
    // No visible name next to the logo.
    expect(andre.replace(/<[^>]+>/g, "")).toBe("");
  });

  it("no logo: the whole name as text, not cut", () => {
    const html = page();
    const bevza = html.match(
      /<button[^>]*aria-label="Bevza\(demo\)"[^>]*>([\s\S]*?)<\/button>/,
    )?.[1];
    expect(bevza?.replace(/<[^>]+>/g, "")).toBe("Bevza(demo)");
  });

  it("a logo on its own colour stands on that colour (Gepur)", () => {
    const gepur = page().match(/<button[^>]*aria-label="Gepur"[^>]*>/)?.[0];
    expect(gepur).toContain("--tile-bg:#ffcfd6");
  });

  it("a chosen tile is pressed and shows the ♥", () => {
    const html = page({ draft: prefs({ brands: ["gepur"] }) });
    const gepur = html.match(
      /<button[^>]*aria-label="Gepur"[^>]*>[\s\S]*?<\/button>/,
    )?.[0];
    expect(gepur).toContain('aria-pressed="true"');
    expect(gepur).toContain("♥");
    const andre = html.match(
      /<button[^>]*aria-label="Andre Tan"[^>]*>[\s\S]*?<\/button>/,
    )?.[0];
    expect(andre).toContain('aria-pressed="false"');
    expect(andre).not.toContain("♥");
  });
});

describe("the chips of the summary", () => {
  const chosen = prefs({
    brands: ["andre tan"],
    colors: ["black"],
    dislikedColors: ["pink"],
    categories: ["tops"],
    topSizes: ["M"],
  });
  const name = (key: string) =>
    BRANDS.find((brand) => brand.key === key)?.name ?? key;

  it("every choice is a chip; its ✕ takes exactly that choice out", () => {
    const chips = chosenChips(chosen, name);
    expect(chips.map((chip) => chip.id)).toEqual([
      "brand:andre tan",
      "liked:black",
      "disliked:pink",
      "top:M",
      "category:tops",
    ]);
    const without = (id: string) =>
      chips.find((chip) => chip.id === id)!.remove(chosen);
    expect(without("brand:andre tan").brands).toEqual([]);
    expect(without("liked:black").colors).toEqual([]);
    expect(without("liked:black").dislikedColors).toEqual(["pink"]);
    expect(without("disliked:pink").dislikedColors).toEqual([]);
    expect(without("top:M").topSizes).toEqual([]);
    expect(without("category:tops").categories).toEqual([]);
    // The rest stays.
    expect(without("category:tops").brands).toEqual(["andre tan"]);
  });

  it("the chips show «ANDRE TAN ✕», «♥ чорний ✕», «✕ рожевий ✕» with a «Прибрати» name", () => {
    const html = page({ draft: chosen, count: 4 });
    expect(html).toContain('aria-label="Прибрати: Andre Tan"');
    expect(html).toContain('aria-label="Прибрати: люблю чорний"');
    expect(html).toContain('aria-label="Прибрати: не люблю рожевий"');
    expect(html).toMatch(
      /data-chip-kind="liked"[^>]*><span aria-hidden="true">♥ чорний<\/span>/,
    );
    expect(html).toMatch(
      /data-chip-kind="disliked"[^>]*><span aria-hidden="true">✕ рожевий<\/span>/,
    );
  });
});

let nextId = 0;
function card(patch: Partial<RankableCard>): RankableCard {
  nextId += 1;
  return {
    id: `c${nextId}`,
    name: "Річ",
    brandName: "Інший",
    priceUah: 1500,
    ...patch,
  };
}

describe("«≈ N речей піднімуться вище»", () => {
  const black = [{ name: "Чорний" }];
  const pink = [{ name: "Рожевий" }];

  it("counts the published cards that match a «люблю» (brand, colour, style, size …)", () => {
    const cards = [
      card({ brandName: "Andre Tan" }),
      card({ colors: black }),
      card({ name: "Сукня з вишивкою" }),
      card({ category: "tops", sizes: [{ label: "M", available: true }] }),
      card({}),
    ];
    expect(liftedCount(cards, prefs({ brands: ["andre tan"] }), brandKey)).toBe(
      1,
    );
    expect(liftedCount(cards, prefs({ colors: ["black"] }), brandKey)).toBe(1);
    expect(liftedCount(cards, prefs({ styles: ["ethno"] }), brandKey)).toBe(1);
    expect(liftedCount(cards, prefs({ topSizes: ["M"] }), brandKey)).toBe(1);
    expect(
      liftedCount(
        cards,
        prefs({ brands: ["andre tan"], colors: ["black"] }),
        brandKey,
      ),
    ).toBe(2);
  });

  it("a «не люблю» colour excludes the card even with a «люблю» of its own", () => {
    const cards = [
      card({ brandName: "Andre Tan", colors: pink }),
      card({ brandName: "Andre Tan", colors: black }),
    ];
    const p = prefs({ brands: ["andre tan"], dislikedColors: ["pink"] });
    expect(liftedCount(cards, p, brandKey)).toBe(1);
  });

  it("only «не люблю» lifts nothing", () => {
    const cards = [card({ colors: black }), card({ colors: pink })];
    expect(
      liftedCount(cards, prefs({ dislikedColors: ["pink"] }), brandKey),
    ).toBe(0);
  });

  it("nothing chosen: null, and the page asks to choose something", () => {
    expect(liftedCount([card({})], prefs(), brandKey)).toBeNull();
    const html = page({ count: null });
    expect(html).toContain(t.nothingChosen);
    expect(html).not.toContain("data-lifted-count");
  });

  it("a count shows as «≈ N» with the right word", () => {
    const html = page({ draft: prefs({ brands: ["gepur"] }), count: 21 });
    expect(html).toContain('data-lifted-count="21">≈ 21</p>');
    expect(html).toContain(t.liftedLabel(21));
    expect(t.liftedLabel(1)).toBe("річ підніметься вище у стрічці");
    expect(t.liftedLabel(3)).toBe("речі піднімуться вище у стрічці");
    expect(t.liftedLabel(5)).toBe("речей піднімуться вище у стрічці");
    expect(t.liftedBar(5)).toBe("≈ 5 речей");
    expect(
      page({ draft: prefs({ brands: ["gepur"] }), count: undefined }),
    ).toContain(t.counting);
  });
});

describe("saving stays by «Зберегти»", () => {
  it("«ЗБЕРЕГТИ», «Скинути все» and «Є незбережені зміни» while the form differs", () => {
    const html = page({ draft: prefs({ brands: ["gepur"] }), dirty: true });
    expect(html).toMatch(
      /<button[^>]*class="[^"]*save[^"]*"[^>]*>Зберегти<\/button>/,
    );
    expect(html).toContain(t.reset);
    expect(html).toContain(t.unsaved);
    const done = page({ status: "saved" });
    expect(done).toContain(t.savedMark);
    expect(done).not.toContain(t.unsaved);
  });

  it("unsaved = another choice than the saved one (a list's order doesn't count)", () => {
    const saved = prefs({ colors: ["white", "black"] });
    expect(
      hasUnsavedChanges(prefs({ colors: ["black", "white"] }), saved),
    ).toBe(false);
    expect(hasUnsavedChanges(prefs({ colors: ["black"] }), saved)).toBe(true);
    expect(
      hasUnsavedChanges(
        prefs({ colors: ["white", "black"], budgetMaxUah: 3000 }),
        saved,
      ),
    ).toBe(true);
  });

  it("the title and the shorter intro", () => {
    const html = page();
    expect(html).toContain(t.pageTitle);
    expect(html).toContain(escaped(t.pageIntroShort));
  });
});

describe("the stage, the doors and the tags", () => {
  it("one hedgehog on the page, dressed by the chosen style", () => {
    const html = page({ draft: prefs({ styles: ["romantic"] }) });
    expect(html).toContain('data-item="bow"');
    expect(html).toContain('data-item="heart-glasses"');
    expect(page()).not.toContain("data-item=");
  });

  it("a later style takes the place of an earlier one's item; sneakers go with any hat", () => {
    expect(outfitOf(["sport", "evening"])).toEqual({
      sneakers: true,
      items: ["headphones", "crown", "sunglasses"],
    });
    const html = page({ draft: prefs({ styles: ["sport", "evening"] }) });
    expect(html).toContain('data-item="crown"');
    expect(html).not.toContain('data-item="headphones"');
  });

  it("a chosen occasion is a pressed door", () => {
    const html = page({ draft: prefs({ occasions: ["date"] }) });
    const door = (name: string) =>
      new RegExp(
        `<button[^>]*aria-pressed="(true|false)"[^>]*>(?:(?!</button>)[\\s\\S])*${name}</button>`,
      ).exec(html.slice(html.indexOf('id="style-occasions"')))?.[1];
    expect(door(t.occasions.everyday)).toBe("false");
    expect(html).toMatch(/aria-pressed="true"[^>]*><span[^>]*doorway/);
  });

  it("the bottom sizes: letters and numbers, each once", () => {
    const html = page();
    expect(html.match(/>27<\/button>/g)).toHaveLength(1);
    expect(html.match(/>XS<\/button>/g)).toHaveLength(2);
  });
});
