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
  fitsJson,
  INCOMPATIBLE_SLOTS,
  isValidSet,
  removedMessage,
  toggle,
  WARDROBE,
  wear,
  type Fit,
  type OverlayItem,
} from "./wardrobe";

afterEach(() => vi.unstubAllGlobals());

describe("the catalogue", () => {
  it("has the same IDs, slots and incompatible slots as the backend (avatarItems.examples.json)", () => {
    expect(WARDROBE.map(({ id, slot }) => ({ id, slot }))).toEqual(
      examples.items,
    );
    expect(INCOMPATIBLE_SLOTS).toEqual(examples.incompatibleSlots);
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
      expect(on.items).toEqual([id]);
      expect(on.removed).toEqual([]);
      expect(toggle(on.items, id).items).toEqual([]);
    },
  );

  it("the hat and the scarf are worn together", () => {
    const both = toggle(toggle([], "beanie-hat").items, "scarf").items;
    expect(both).toEqual(["scarf", "beanie-hat"]);
    expect(isValidSet(both)).toBe(true);
  });

  it("a hoodie takes the hat off, with the message", () => {
    const result = wear(["beanie-hat", "scarf"], "hoodie-bear");
    expect(result.items).toEqual(["hoodie-bear", "scarf"]);
    expect(result.removed).toEqual(["beanie-hat"]);
    expect(removedMessage(result.removed)).toBe(
      "Шапку знято: під капюшон вона не влазить",
    );
  });

  it("the hat takes the hoodie off, with the message", () => {
    const result = wear(["hoodie-frog"], "beanie-hat");
    expect(result.items).toEqual(["beanie-hat"]);
    expect(result.removed).toEqual(["hoodie-frog"]);
    expect(removedMessage(result.removed)).toBe(
      "Худі знято: під капюшон шапка не влазить",
    );
  });

  it("one item per slot: the other hoodie replaces the first one silently", () => {
    const result = wear(["hoodie-bear", "scarf"], "hoodie-frog");
    expect(result.items).toEqual(["hoodie-frog", "scarf"]);
    expect(result.removed).toEqual([]);
    expect(removedMessage(result.removed)).toBeNull();
  });

  it("the scarf sits on each hoodie at its own place", () => {
    const onBase = avatarLayers(["scarf"]).overlays[0]?.fit;
    const onBear = avatarLayers(["scarf", "hoodie-bear"]).overlays[0]?.fit;
    const onFrog = avatarLayers(["hoodie-frog", "scarf"]).overlays[0]?.fit;
    expect(onBase).toBeDefined();
    expect(onBear).toBeDefined();
    expect(onFrog).toBeDefined();
    expect(onBear).not.toEqual(onBase);
    expect(onFrog).not.toEqual(onBear);
    expect(avatarLayers(["hoodie-bear", "scarf"]).body).toBe(
      findItem("hoodie-bear")?.src,
    );
  });

  it("unknown IDs (an item removed from the catalogue) are ignored", () => {
    expect(avatarLayers(["crown", "scarf"]).overlays).toHaveLength(1);
    expect(toggle(["crown"], "scarf").items).toEqual(["scarf"]);
  });
});

describe("BuyerAvatar", () => {
  it("without items: the plain hedgehog, «Аватар: їжачок», no overlays", () => {
    const html = renderToString(<BuyerAvatar size={140} />);
    expect(html).toContain(`src="${BASE_HEDGEHOG}"`);
    expect(html).toContain('alt="Аватар: їжачок"');
    expect(html.match(/<img/g)).toHaveLength(1);
  });

  it("with the hat and the scarf: two overlays in % of the canvas, the alt says what is worn", () => {
    const html = renderToString(
      <BuyerAvatar size={140} items={["beanie-hat", "scarf"]} />,
    );
    expect(html).toContain(`src="${BASE_HEDGEHOG}"`);
    expect(html).toContain('alt="Аватар: їжачок у шарфі та шапці"');
    expect(html).toMatch(
      /<img[^>]*alt=""[^>]*data-item="scarf"[^>]*style="left:43%;top:44%;width:48%;transform:rotate\(-16deg\)"/,
    );
    expect(html).toMatch(/data-item="beanie-hat"[^>]*style="left:43%;top:8%/);
  });

  it("with a hoodie: the costume replaces the hedgehog's picture", () => {
    const html = renderToString(
      <BuyerAvatar size={32} decorative items={["hoodie-frog"]} />,
    );
    expect(html).toContain(`src="${findItem("hoodie-frog")?.src}"`);
    expect(html).not.toContain(`src="${BASE_HEDGEHOG}"`);
    expect(html).toContain('alt=""');
  });

  it("the alt of a hoodie with the scarf", () => {
    expect(avatarAlt(["scarf", "hoodie-frog"])).toBe(
      "Аватар: їжачок у худі-жабці та шарфі",
    );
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

    await putAvatarItems(["hoodie-bear", "scarf"]);
    const put = fetchSpy.mock.calls[0];
    expect(put?.[1]?.method).toBe("PUT");
    // «Reload»: nothing is kept in the page; the next GET brings the set back.
    await expect(getAvatarItems()).resolves.toEqual({
      itemIds: ["hoodie-bear", "scarf"],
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
    const messages: string[] = [];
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
        const result = toggle(shown, id);
        shown = result.items;
        const message = removedMessage(result.removed);
        if (message) messages.push(message);
        saver.save(shown);
      },
      takeOffAll() {
        shown = [];
        saver.save(shown);
      },
      shown: () => shown,
      messages,
      saved: async () => {
        await saver.idle();
        return (await getAvatarItems()).itemIds;
      },
    };
  }

  it("hat, then scarf → both; scarf again → off, the hat stays", async () => {
    const page = wardrobe();
    page.click("beanie-hat");
    page.click("scarf");
    expect(page.shown()).toEqual(["scarf", "beanie-hat"]);
    page.click("scarf");
    expect(page.shown()).toEqual(["beanie-hat"]);
    await expect(page.saved()).resolves.toEqual(["beanie-hat"]);
  });

  it("a hoodie takes the hat off and keeps the scarf; the hat then takes the hoodie off", async () => {
    const page = wardrobe();
    page.click("beanie-hat");
    page.click("scarf");
    page.click("hoodie-bear");
    expect(page.shown()).toEqual(["hoodie-bear", "scarf"]);
    page.click("beanie-hat");
    expect(page.shown()).toEqual(["scarf", "beanie-hat"]);
    expect(page.messages).toEqual([
      "Шапку знято: під капюшон вона не влазить",
      "Худі знято: під капюшон шапка не влазить",
    ]);
    await expect(page.saved()).resolves.toEqual(["scarf", "beanie-hat"]);
  });

  it("«Зняти все» empties the set on the server too", async () => {
    const page = wardrobe();
    page.click("hoodie-frog");
    page.click("scarf");
    page.takeOffAll();
    expect(page.shown()).toEqual([]);
    await expect(page.saved()).resolves.toEqual([]);
  });

  it("several items are there after a reload", async () => {
    const page = wardrobe();
    page.click("scarf");
    page.click("hoodie-frog");
    // «reload»: nothing kept in the page, the GET brings both back
    await expect(page.saved()).resolves.toEqual(["hoodie-frog", "scarf"]);
    expect(avatarLayers(await page.saved()).overlays).toHaveLength(1);
  });
});

describe("fit of the overlays (catalogue, dev fit editor)", () => {
  const scarf = findItem("scarf") as OverlayItem;

  it("the catalogue's fit is applied to the layer: shift, scale, rotation in % of the canvas", () => {
    const html = renderToString(
      <BuyerAvatar size={220} items={["hoodie-frog", "scarf"]} />,
    );
    expect(html).toMatch(
      /data-item="scarf"[^>]*style="left:38%;top:45%;width:52%;transform:rotate\(-12deg\)"/,
    );
  });

  it("the scarf sits higher than before, under the muzzle, tilted along the neck", () => {
    const fit = scarf.fits.base!;
    expect(fit.y).toBeLessThan(46); // was 46: on the belly
    expect(fit.rotate).toBeLessThan(0);
  });

  it("an override replaces the catalogue's fit for that body only", () => {
    const overrides = { scarf: { base: { x: 1, y: 2, scale: 30, rotate: 5 } } };
    expect(avatarLayers(["scarf"], overrides).overlays[0]?.fit).toEqual(
      overrides.scarf.base,
    );
    expect(
      avatarLayers(["hoodie-bear", "scarf"], overrides).overlays[0]?.fit,
    ).toEqual(scarf.fits["hoodie-bear"]);
    const html = renderToString(
      <BuyerAvatar size={220} items={["scarf"]} fits={overrides} />,
    );
    expect(html).toMatch(
      /data-item="scarf"[^>]*style="left:1%;top:2%;width:30%;transform:rotate\(5deg\)"/,
    );
  });

  it("layers: equal layers keep the slot order, a higher layer is drawn over", () => {
    const ids = (overrides = {}) =>
      avatarLayers(["beanie-hat", "scarf"], overrides).overlays.map(
        (o) => o.item.id,
      );
    expect(ids()).toEqual(["scarf", "beanie-hat"]);
    expect(ids({ scarf: { base: { ...scarf.fits.base!, layer: 1 } } })).toEqual(
      ["beanie-hat", "scarf"],
    );
  });

  it("an overlay drawn on the body's own canvas needs no fitting", () => {
    expect(CANVAS_FIT).toEqual({ x: 0, y: 0, scale: 100, rotate: 0 });
  });

  it("«Скопіювати налаштування»: valid JSON with the fits of every body, changes included", () => {
    const overrides = {
      scarf: { base: { x: 43.25, y: 44, scale: 48, rotate: -16, layer: 1 } },
    };
    const parsed = JSON.parse(fitsJson(scarf, overrides)) as {
      id: string;
      kind: string;
      fits: Record<string, Fit>;
    };
    expect(parsed.id).toBe("scarf");
    expect(parsed.kind).toBe("overlay");
    expect(Object.keys(parsed.fits)).toEqual([
      "base",
      "hoodie-bear",
      "hoodie-frog",
    ]);
    expect(parsed.fits.base).toEqual({
      x: 43.3,
      y: 44,
      scale: 48,
      rotate: -16,
      layer: 1,
    });
    expect(parsed.fits["hoodie-frog"]).toEqual(scarf.fits["hoodie-frog"]);
    // Pasted back, it is a valid `fits` of the catalogue.
    const html = renderToString(
      <BuyerAvatar
        size={220}
        items={["scarf"]}
        fits={{ scarf: parsed.fits }}
      />,
    );
    expect(html).toContain('data-item="scarf"');
  });
});
