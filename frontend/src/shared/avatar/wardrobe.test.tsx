import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { BuyerAvatar } from "../BuyerAvatar/BuyerAvatar";
import examples from "./avatarItems.examples.json";
import { createAvatarSaver } from "./avatarSaver";
import { getAvatarItems, putAvatarItems } from "./useAvatarItems";
import {
  avatarAlt,
  avatarLayers,
  BASE_HEDGEHOG,
  CANVAS_FIT,
  findItem,
  isValidSet,
  normalizeItems,
  SLOTS,
  toggle,
  WARDROBE,
  wear,
  type OverlayItem,
} from "./wardrobe";

afterEach(() => vi.unstubAllGlobals());

describe("the catalogue", () => {
  it("has the same IDs and slots as the backend (avatarItems.examples.json)", () => {
    expect(WARDROBE.map(({ id, slot }) => ({ id, slot }))).toEqual(
      examples.items,
    );
  });

  it("five things for the head, two pairs of glasses and the hoodie, in the order of the cards; the hoodie lowest, the glasses under the hat", () => {
    expect(WARDROBE.map((item) => item.id)).toEqual([
      "beanie-hat",
      "bow",
      "crown",
      "mushroom-hat",
      "wizard-hat",
      "sunglasses",
      "heart-glasses",
      "hoodie-fulla",
    ]);
    expect(SLOTS).toEqual(["body", "eyes", "head"]);
  });

  it("judges every shared set like AvatarCatalog.java", () => {
    for (const { itemIds, valid } of examples.sets) {
      expect(isValidSet(itemIds), JSON.stringify(itemIds)).toBe(valid);
    }
  });

  it("every item is free for now, but has room for a price", () => {
    for (const item of WARDROBE) expect(item.priceUah).toBeNull();
  });
});

describe("wearing and taking off", () => {
  it.each(WARDROBE.map((item) => item.id))(
    "%s goes on with one click and comes off with the next",
    (id) => {
      const on = toggle([], id);
      expect(on).toEqual([id]);
      expect(avatarLayers(on).overlays.map((o) => o.item.id)).toEqual([id]);
      expect(toggle(on, id)).toEqual([]);
    },
  );

  it("one thing on the head at a time: the crown replaces the bow", () => {
    const bow = toggle([], "bow");
    expect(toggle(bow, "crown")).toEqual(["crown"]);
    expect(wear(["sunglasses", "bow"], "crown")).toEqual([
      "sunglasses",
      "crown",
    ]);
    for (const hat of ["beanie-hat", "mushroom-hat", "wizard-hat"]) {
      expect(wear(["crown"], hat)).toEqual([hat]);
    }
  });

  it.each(["beanie-hat", "bow", "crown", "mushroom-hat", "wizard-hat"])(
    "the glasses go with %s, drawn under it",
    (hat) => {
      const both = toggle(toggle([], hat), "sunglasses");
      expect(both).toEqual(["sunglasses", hat]);
      expect(isValidSet(both)).toBe(true);
      expect(avatarLayers(both).overlays.map((o) => o.item.id)).toEqual([
        "sunglasses",
        hat,
      ]);
      // and the other way round: a hat put on over the glasses keeps them
      expect(toggle(["sunglasses"], hat)).toEqual(["sunglasses", hat]);
    },
  );

  it("one pair of glasses at a time: the heart glasses replace the sunglasses and back", () => {
    expect(toggle(["sunglasses"], "heart-glasses")).toEqual(["heart-glasses"]);
    expect(toggle(["heart-glasses"], "sunglasses")).toEqual(["sunglasses"]);
    expect(
      wear(["hoodie-fulla", "sunglasses", "crown"], "heart-glasses"),
    ).toEqual(["hoodie-fulla", "heart-glasses", "crown"]);
    expect(isValidSet(["sunglasses", "heart-glasses"])).toBe(false);
  });

  it.each(["beanie-hat", "bow", "crown", "mushroom-hat", "wizard-hat"])(
    "the hoodie goes with %s and either pair of glasses, drawn under both",
    (hat) => {
      for (const glasses of ["sunglasses", "heart-glasses"]) {
        const all = toggle(toggle(toggle([], hat), glasses), "hoodie-fulla");
        expect(all).toEqual(["hoodie-fulla", glasses, hat]);
        expect(isValidSet(all)).toBe(true);
        expect(avatarLayers(all).overlays.map((o) => o.item.id)).toEqual([
          "hoodie-fulla",
          glasses,
          hat,
        ]);
        // and the other way round: the hoodie first keeps itself under the rest
        expect(toggle(toggle(["hoodie-fulla"], glasses), hat)).toEqual(all);
      }
    },
  );

  it("old IDs (scarf, hoodies — removed from the catalogue) are ignored", () => {
    const stored = ["scarf", "hoodie-bear", "crown", "hoodie-frog"];
    expect(normalizeItems(stored)).toEqual(["crown"]);
    expect(avatarLayers(stored).body).toBe(BASE_HEDGEHOG);
    expect(avatarLayers(stored).overlays.map((o) => o.item.id)).toEqual([
      "crown",
    ]);
    expect(avatarAlt(stored)).toBe("Аватар: їжачок у короні");
    expect(toggle(["scarf"], "sunglasses")).toEqual(["sunglasses"]);
    expect(avatarAlt(["hoodie-frog"])).toBe("Аватар: їжачок");
  });
});

describe("BuyerAvatar", () => {
  it("without items: the plain hedgehog, «Аватар: їжачок», no overlays", () => {
    const html = renderToString(<BuyerAvatar size={140} />);
    expect(html).toContain(`src="${BASE_HEDGEHOG}"`);
    expect(html).toContain('alt="Аватар: їжачок"');
    expect(html.match(/<img/g)).toHaveLength(1);
  });

  it("with the wizard hat and the glasses: two overlays in % of the canvas, the alt says what is worn", () => {
    const html = renderToString(
      <BuyerAvatar size={140} items={["wizard-hat", "sunglasses"]} />,
    );
    expect(html).toContain(`src="${BASE_HEDGEHOG}"`);
    expect(html).toContain('alt="Аватар: їжачок у окулярах та шапці мага"');
    expect(html).toMatch(
      /<img[^>]*alt=""[^>]*data-item="sunglasses"[^>]*style="left:56%;top:30%;width:36%"/,
    );
    expect(html).toMatch(
      /data-item="wizard-hat"[^>]*style="left:39%;top:4%;width:54%;transform:rotate\(12deg\)"/,
    );
    // the glasses are drawn first (under the hat)
    expect(html.indexOf('data-item="sunglasses"')).toBeLessThan(
      html.indexOf('data-item="wizard-hat"'),
    );
  });

  it.each([
    ["beanie-hat", "Аватар: їжачок у шапці"],
    ["bow", "Аватар: їжачок у бантику"],
    ["crown", "Аватар: їжачок у короні"],
    ["mushroom-hat", "Аватар: їжачок у шапці-грибочку"],
    ["wizard-hat", "Аватар: їжачок у шапці мага"],
    ["sunglasses", "Аватар: їжачок у окулярах"],
    ["heart-glasses", "Аватар: їжачок у окулярах-сердечках"],
    ["hoodie-fulla", "Аватар: їжачок у худі FULLA"],
  ])("the alt with %s: «%s»", (id, alt) => {
    expect(avatarAlt([id])).toBe(alt);
  });

  it("a decorative avatar has an empty alt", () => {
    const html = renderToString(
      <BuyerAvatar size={32} decorative items={["crown"]} />,
    );
    expect(html).toContain('alt=""');
    expect(html).not.toContain("Аватар:");
  });
});

describe("saved on the server (GET/PUT /api/me/avatar)", () => {
  it("what was put on is there again after a reload", async () => {
    // A fake backend: PUT replaces the set, GET answers with it.
    let stored: string[] = [];
    const fetchSpy = vi.fn((path: string, init?: RequestInit) => {
      expect(path).toBe("/api/me/avatar");
      if (init?.method === "PUT") {
        stored = (JSON.parse(init.body as string) as { itemIds: string[] })
          .itemIds;
      }
      return Promise.resolve(
        new Response(JSON.stringify({ itemIds: stored }), { status: 200 }),
      );
    });
    vi.stubGlobal("fetch", fetchSpy);

    await putAvatarItems(["sunglasses", "crown"]);
    const put = fetchSpy.mock.calls[0];
    expect(put?.[1]?.method).toBe("PUT");
    // «Reload»: nothing is kept in the page; the next GET brings the set back.
    await expect(getAvatarItems()).resolves.toEqual({
      itemIds: ["sunglasses", "crown"],
    });
  });
});

describe("a sequence of clicks on the cards, saved like on the page", () => {
  /**
   * The page's flow without a DOM: each click toggles from the newest set, the saver sends it,
   * a fake server keeps it; «reload» = a new GET.
   */
  function wardrobe() {
    let server: string[] = [];
    let shown: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((_path: string, init?: RequestInit) => {
        if (init?.method === "PUT") {
          const ids = (JSON.parse(init.body as string) as { itemIds: string[] })
            .itemIds;
          if (!isValidSet(ids)) {
            return Promise.resolve(
              new Response(
                JSON.stringify({
                  error: { code: "VALIDATION_FAILED", message: "x" },
                }),
                { status: 400 },
              ),
            );
          }
          server = ids;
        }
        return Promise.resolve(
          new Response(JSON.stringify({ itemIds: server }), { status: 200 }),
        );
      }),
    );
    const saver = createAvatarSaver({
      put: putAvatarItems,
      onSaved: () => undefined,
      onFailed: (error) => {
        throw error;
      },
    });
    return {
      click(id: string) {
        shown = toggle(shown, id);
        saver.save(shown);
      },
      takeOffAll() {
        shown = [];
        saver.save(shown);
      },
      shown: () => shown,
      saved: async () => {
        await saver.idle();
        return (await getAvatarItems()).itemIds;
      },
    };
  }

  it("bow, then glasses → both; glasses again → off, the bow stays", async () => {
    const page = wardrobe();
    page.click("bow");
    page.click("sunglasses");
    expect(page.shown()).toEqual(["sunglasses", "bow"]);
    page.click("sunglasses");
    expect(page.shown()).toEqual(["bow"]);
    await expect(page.saved()).resolves.toEqual(["bow"]);
  });

  it("the crown replaces the bow and keeps the glasses", async () => {
    const page = wardrobe();
    page.click("bow");
    page.click("sunglasses");
    page.click("crown");
    expect(page.shown()).toEqual(["sunglasses", "crown"]);
    await expect(page.saved()).resolves.toEqual(["sunglasses", "crown"]);
  });

  it("«Зняти все» empties the set on the server too", async () => {
    const page = wardrobe();
    page.click("mushroom-hat");
    page.click("sunglasses");
    page.takeOffAll();
    expect(page.shown()).toEqual([]);
    await expect(page.saved()).resolves.toEqual([]);
  });

  it("several items are there after a reload", async () => {
    const page = wardrobe();
    page.click("sunglasses");
    page.click("wizard-hat");
    // «reload»: nothing kept in the page, the GET brings both back
    await expect(page.saved()).resolves.toEqual(["sunglasses", "wizard-hat"]);
    expect(avatarLayers(await page.saved()).overlays).toHaveLength(2);
  });
});

describe("fit of the overlays (fixed in the catalogue)", () => {
  it.each([
    ["beanie-hat", { x: 43, y: 8, scale: 47, rotate: 14 }],
    ["bow", { x: 42, y: 22, scale: 30, rotate: -8 }],
    ["crown", { x: 51, y: 17, scale: 30, rotate: 14 }],
    ["mushroom-hat", { x: 43, y: 13, scale: 48, rotate: 14 }],
    ["wizard-hat", { x: 39, y: 4, scale: 54, rotate: 12 }],
    ["sunglasses", { x: 56, y: 30, scale: 36, rotate: 0 }],
    ["heart-glasses", { x: 55, y: 29, scale: 38, rotate: 0 }],
    ["hoodie-fulla", { x: 0, y: 0, scale: 100, rotate: 0 }],
  ])("%s sits on the hedgehog at its checked place", (id, fit) => {
    expect((findItem(id) as OverlayItem).fits).toEqual({ base: fit });
  });

  it("the catalogue's fit is applied to the layer: shift, scale, rotation in % of the canvas", () => {
    const html = renderToString(<BuyerAvatar size={220} items={["bow"]} />);
    expect(html).toMatch(
      /data-item="bow"[^>]*style="left:42%;top:22%;width:30%;transform:rotate\(-8deg\)"/,
    );
  });

  it("an overlay drawn on the body's own canvas needs no fitting", () => {
    expect(CANVAS_FIT).toEqual({ x: 0, y: 0, scale: 100, rotate: 0 });
    expect((findItem("hoodie-fulla") as OverlayItem).fits).toEqual({
      base: CANVAS_FIT,
    });
  });

  it("the hoodie covers the whole canvas and is drawn first, under the glasses and the hat", () => {
    const html = renderToString(
      <BuyerAvatar
        size={140}
        items={["crown", "heart-glasses", "hoodie-fulla"]}
      />,
    );
    expect(html).toMatch(
      /data-item="hoodie-fulla"[^>]*style="left:0%;top:0%;width:100%"/,
    );
    expect(html).toContain(
      'alt="Аватар: їжачок у худі FULLA, окулярах-сердечках та короні"',
    );
    const at = (id: string) => html.indexOf(`data-item="${id}"`);
    expect(at("hoodie-fulla")).toBeLessThan(at("heart-glasses"));
    expect(at("heart-glasses")).toBeLessThan(at("crown"));
  });
});
