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
  findItem,
  fitOf,
  isValidSet,
  itemName,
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

  it("sixteen items in the order of the cards; drawn look, scarf, coffee, glasses, hat", () => {
    expect(WARDROBE.map((item) => item.id)).toEqual([
      "beanie-hat",
      "bow",
      "crown",
      "mushroom-hat",
      "wizard-hat",
      "headphones",
      "cap",
      "sunglasses",
      "fulla-hedgehog-hoodie",
      "heart-glasses",
      "scarf",
      "coffee",
      "magic-wand",
      "fulla-hedgehog-dino",
      "fulla-hedgehog-bear-hoodie",
      "fulla-hedgehog-sneakers",
    ]);
    expect(SLOTS).toEqual(["look", "neck", "hand", "eyes", "head"]);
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
      const layers = avatarLayers(on);
      if (findItem(id)?.kind === "costume") {
        // a ready-made look is the whole picture: no overlay
        expect(layers.body).toBe(findItem(id)?.src);
        expect(layers.overlays).toEqual([]);
      } else {
        expect(layers.body).toBe(BASE_HEDGEHOG);
        expect(layers.overlays.map((o) => o.item.id)).toEqual([id]);
      }
      expect(toggle(on, id)).toEqual([]);
    },
  );

  it("the dino look is worn alone: it takes everything off, anything else takes it off", () => {
    const dino = "fulla-hedgehog-dino";
    expect(findItem(dino)?.kind).toBe("costume");
    expect(findItem(dino)?.slot).toBe("look");
    const outfit = ["scarf", "magic-wand", "sunglasses", "crown"];
    expect(wear(outfit, dino)).toEqual([dino]);
    expect(toggle(outfit, dino)).toEqual([dino]);
    for (const id of [
      "magic-wand",
      "coffee",
      "crown",
      "fulla-hedgehog-hoodie",
      "fulla-hedgehog-bear-hoodie",
    ]) {
      expect(toggle([dino], id)).toEqual([id]);
    }
    expect(isValidSet([dino])).toBe(true);
    expect(isValidSet([dino, "magic-wand"])).toBe(false);
    expect(isValidSet(["crown", dino])).toBe(false);
    // a stored set that mixes them (never saved by the page) shows the look alone
    expect(normalizeItems(["crown", dino, "coffee"])).toEqual([dino]);
    const layers = avatarLayers([dino, "magic-wand"]);
    expect(layers.bodyId).toBe(dino);
    expect(layers.overlays).toEqual([]);
    expect(avatarAlt([dino])).toBe("Аватар: їжачок у костюмі динозаврика");
  });

  it.each(WARDROBE.filter((item) => item.kind === "overlay").map((i) => i.id))(
    "%s is never drawn over the dino look (no fit on it)",
    (id) => {
      expect(
        fitOf(findItem(id) as OverlayItem, "fulla-hedgehog-dino"),
      ).toBeUndefined();
    },
  );

  it("one thing on the head at a time: the crown replaces the bow", () => {
    const bow = toggle([], "bow");
    expect(toggle(bow, "crown")).toEqual(["crown"]);
    expect(wear(["sunglasses", "bow"], "crown")).toEqual([
      "sunglasses",
      "crown",
    ]);
    for (const hat of [
      "beanie-hat",
      "mushroom-hat",
      "wizard-hat",
      "headphones",
      "cap",
    ]) {
      expect(wear(["crown"], hat)).toEqual([hat]);
    }
  });

  it.each([
    "beanie-hat",
    "bow",
    "crown",
    "mushroom-hat",
    "wizard-hat",
    "headphones",
    "cap",
  ])("the glasses go with %s, drawn under it", (hat) => {
    const both = toggle(toggle([], hat), "sunglasses");
    expect(both).toEqual(["sunglasses", hat]);
    expect(isValidSet(both)).toBe(true);
    expect(avatarLayers(both).overlays.map((o) => o.item.id)).toEqual([
      "sunglasses",
      hat,
    ]);
    // and the other way round: a hat put on over the glasses keeps them
    expect(toggle(["sunglasses"], hat)).toEqual(["sunglasses", hat]);
  });

  it("a removed item cannot be put on: the outfit stays as it was", () => {
    expect(toggle(["sunglasses"], "hoodie-bear")).toEqual(["sunglasses"]);
    expect(wear(["crown"], "hoodie-frog")).toEqual(["crown"]);
    expect(isValidSet(["hoodie-bear"])).toBe(false);
  });

  it("the heart glasses replace the sunglasses (one thing for the eyes)", () => {
    expect(wear(["sunglasses", "crown"], "heart-glasses")).toEqual([
      "heart-glasses",
      "crown",
    ]);
    expect(isValidSet(["sunglasses", "heart-glasses"])).toBe(false);
  });

  it("the magic wand and the coffee share the paw: one takes the other off", () => {
    expect(findItem("magic-wand")?.slot).toBe(findItem("coffee")?.slot);
    expect(wear(["scarf", "coffee", "crown"], "magic-wand")).toEqual([
      "scarf",
      "magic-wand",
      "crown",
    ]);
    expect(toggle(["magic-wand"], "coffee")).toEqual(["coffee"]);
    expect(isValidSet(["coffee", "magic-wand"])).toBe(false);
    // Drawn where the coffee is drawn: over the scarf, under the glasses and the hat.
    expect(
      avatarLayers(["crown", "sunglasses", "magic-wand", "scarf"]).overlays.map(
        (o) => o.item.id,
      ),
    ).toEqual(["scarf", "magic-wand", "sunglasses", "crown"]);
  });

  it("one item in every overlay slot: drawn scarf, coffee, glasses, hat", () => {
    let outfit: string[] = [];
    for (const id of ["crown", "sunglasses", "coffee", "scarf"]) {
      outfit = toggle(outfit, id);
    }
    expect(outfit).toEqual(["scarf", "coffee", "sunglasses", "crown"]);
    expect(isValidSet(outfit)).toBe(true);
    expect(avatarLayers(outfit).overlays.map((o) => o.item.id)).toEqual(outfit);
  });

  it("old IDs (bear and frog hoodies — removed from the catalogue) are ignored", () => {
    const stored = ["hoodie-bear", "crown", "hoodie-frog"];
    expect(normalizeItems(stored)).toEqual(["crown"]);
    expect(avatarLayers(stored).body).toBe(BASE_HEDGEHOG);
    expect(avatarLayers(stored).overlays.map((o) => o.item.id)).toEqual([
      "crown",
    ]);
    expect(avatarAlt(stored)).toBe("Аватар: їжачок у короні");
    expect(toggle(["hoodie-bear"], "sunglasses")).toEqual(["sunglasses"]);
    expect(avatarAlt(["hoodie-frog"])).toBe("Аватар: їжачок");
  });

  it("saved with the old FULLA hoodie layer (hoodie-fulla, now a look): the layer is dropped, the rest stays", () => {
    const stored = ["hoodie-fulla", "heart-glasses", "scarf", "crown"];
    expect(normalizeItems(stored)).toEqual(["scarf", "heart-glasses", "crown"]);
    expect(isValidSet(["hoodie-fulla"])).toBe(false);
    expect(avatarLayers(["hoodie-fulla"]).body).toBe(BASE_HEDGEHOG);
    expect(avatarAlt(["hoodie-fulla"])).toBe("Аватар: їжачок");
  });

  it.each([
    ["fulla-hedgehog-hoodie", "Худі FULLA", "Аватар: їжачок у худі FULLA"],
    [
      "fulla-hedgehog-bear-hoodie",
      "Худі Ведмедик",
      "Аватар: їжачок у худі-ведмедику",
    ],
    ["fulla-hedgehog-sneakers", "Кросівочки", "Аватар: їжачок у кросівочках"],
  ])("the %s look («%s») is the whole avatar, worn alone", (id, name, alt) => {
    const item = findItem(id);
    expect(item?.kind).toBe("costume");
    expect(item?.slot).toBe("look");
    expect(itemName(id)).toBe(name);
    expect(item?.src).toMatch(new RegExp(`/${id}\\.png$`));
    // it takes everything off, and anything else takes it off
    expect(wear(["scarf", "magic-wand", "heart-glasses", "crown"], id)).toEqual(
      [id],
    );
    expect(toggle([id], "magic-wand")).toEqual(["magic-wand"]);
    expect(toggle([id], "fulla-hedgehog-dino")).toEqual([
      "fulla-hedgehog-dino",
    ]);
    expect(isValidSet([id])).toBe(true);
    expect(isValidSet([id, "crown"])).toBe(false);
    const layers = avatarLayers([id]);
    expect(layers.body).toBe(item?.src);
    expect(layers.overlays).toEqual([]);
    expect(avatarAlt([id])).toBe(alt);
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
      /data-item="wizard-hat"[^>]*style="left:44%;top:13.5%;width:47.6%;transform:rotate\(12deg\)"/,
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
    ["headphones", "Аватар: їжачок у навушниках"],
    ["cap", "Аватар: їжачок у кепці"],
    ["sunglasses", "Аватар: їжачок у окулярах"],
    ["fulla-hedgehog-hoodie", "Аватар: їжачок у худі FULLA"],
    ["fulla-hedgehog-bear-hoodie", "Аватар: їжачок у худі-ведмедику"],
    ["heart-glasses", "Аватар: їжачок у окулярах-сердечках"],
    ["scarf", "Аватар: їжачок у шарфі"],
    ["fulla-hedgehog-dino", "Аватар: їжачок у костюмі динозаврика"],
    ["fulla-hedgehog-sneakers", "Аватар: їжачок у кросівочках"],
  ])("the alt with %s: «%s»", (id, alt) => {
    expect(avatarAlt([id])).toBe(alt);
  });

  it("an avatar saved with the old hoodie-bear renders without error and without that layer", () => {
    const render = () =>
      renderToString(
        <BuyerAvatar size={140} items={["hoodie-bear", "sunglasses"]} />,
      );
    expect(render).not.toThrow();
    const html = render();
    expect(html).not.toContain("hoodie-bear");
    expect(html).toContain(`src="${BASE_HEDGEHOG}"`);
    expect(html).toContain('alt="Аватар: їжачок у окулярах"');
    // the hedgehog and the glasses only: no empty layer for the hoodie
    expect(html.match(/<img/g)).toHaveLength(2);
    expect(html).toContain('data-item="sunglasses"');
  });

  it("the three in-place pictures cover the whole canvas, drawn from src (not the thumb)", () => {
    const html = renderToString(
      <BuyerAvatar size={140} items={["scarf", "coffee", "heart-glasses"]} />,
    );
    for (const id of ["scarf", "coffee", "heart-glasses"]) {
      expect(html).toMatch(
        new RegExp(
          `<img[^>]*src="[^"]*/${id}\\.png"[^>]*data-item="${id}"[^>]*style="left:0%;top:0%;width:100%"`,
        ),
      );
    }
    expect(html).not.toContain("-thumb.png");
  });

  it("the dino look replaces the hedgehog's picture: one image, no overlays", () => {
    const html = renderToString(
      <BuyerAvatar size={140} items={["fulla-hedgehog-dino"]} />,
    );
    expect(html).toMatch(/<img[^>]*src="[^"]*\/fulla-hedgehog-dino\.png"/);
    expect(html).not.toContain(`src="${BASE_HEDGEHOG}"`);
    expect(html.match(/<img/g)).toHaveLength(1);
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

  it.each(["heart-glasses", "scarf", "coffee", "magic-wand"])(
    "%s: a click puts it on, it is saved and drawn on the avatar after a reload",
    async (id) => {
      const page = wardrobe();
      page.click(id);
      expect(page.shown()).toEqual([id]);
      const saved = await page.saved();
      expect(saved).toEqual([id]);
      expect(avatarLayers(saved).overlays.map((o) => o.item.id)).toEqual([id]);
      const html = renderToString(<BuyerAvatar size={140} items={saved} />);
      expect(html).toMatch(
        new RegExp(`<img[^>]*src="[^"]*/${id}\\.png"[^>]*data-item="${id}"`),
      );
    },
  );

  it("the dino look after a crown and the wand: saved alone; the wand then replaces it", async () => {
    const page = wardrobe();
    page.click("crown");
    page.click("magic-wand");
    page.click("fulla-hedgehog-dino");
    expect(page.shown()).toEqual(["fulla-hedgehog-dino"]);
    await expect(page.saved()).resolves.toEqual(["fulla-hedgehog-dino"]);
    page.click("magic-wand");
    await expect(page.saved()).resolves.toEqual(["magic-wand"]);
  });

  it.each([
    "fulla-hedgehog-hoodie",
    "fulla-hedgehog-dino",
    "fulla-hedgehog-bear-hoodie",
    "fulla-hedgehog-sneakers",
  ])(
    "the %s look: a click puts it on, it is saved and is the whole avatar after a reload",
    async (id) => {
      const page = wardrobe();
      page.click("scarf");
      page.click("crown");
      page.click(id);
      expect(page.shown()).toEqual([id]);
      const saved = await page.saved();
      expect(saved).toEqual([id]);
      const html = renderToString(<BuyerAvatar size={140} items={saved} />);
      expect(html).toMatch(new RegExp(`<img[^>]*src="[^"]*/${id}\\.png"`));
      expect(html).not.toContain(`src="${BASE_HEDGEHOG}"`);
      expect(html.match(/<img/g)).toHaveLength(1);
    },
  );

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
    ["beanie-hat", { x: 36, y: 6, scale: 50, rotate: -4 }],
    ["bow", { x: 38, y: 14, scale: 30, rotate: -14 }],
    ["crown", { x: 48, y: 14, scale: 30, rotate: 4 }],
    ["mushroom-hat", { x: 34, y: 10, scale: 54, rotate: -10 }],
    ["wizard-hat", { x: 44, y: 13.5, scale: 47.6, rotate: 12 }],
    ["headphones", { x: 40.6, y: 12.5, scale: 47.5, rotate: 0 }],
    ["cap", { x: 32.7, y: 2.3, scale: 56.1, rotate: 0 }],
    ["sunglasses", { x: 56, y: 30, scale: 36, rotate: 0 }],
    ["heart-glasses", { x: 0, y: 0, scale: 100, rotate: 0 }],
    ["scarf", { x: 0, y: 0, scale: 100, rotate: 0 }],
    ["coffee", { x: 0, y: 0, scale: 100, rotate: 0 }],
    ["magic-wand", { x: 48.5, y: 50.5, scale: 35.5, rotate: 0 }],
  ])("%s sits on the hedgehog at its checked place", (id, fit) => {
    expect((findItem(id) as OverlayItem).fits).toEqual({ base: fit });
  });

  it.each(["coffee", "magic-wand"])(
    "%s is never drawn over a ready-made costume (it has a fit only on the plain hedgehog)",
    (id) => {
      const item = findItem(id) as OverlayItem;
      expect(fitOf(item, "base")).toBeDefined();
      expect(fitOf(item, "some-costume")).toBeUndefined();
    },
  );

  it("the catalogue's fit is applied to the layer: shift, scale, rotation in % of the canvas", () => {
    const html = renderToString(<BuyerAvatar size={220} items={["bow"]} />);
    expect(html).toMatch(
      /data-item="bow"[^>]*style="left:38%;top:14%;width:30%;transform:rotate\(-14deg\)"/,
    );
  });
});
