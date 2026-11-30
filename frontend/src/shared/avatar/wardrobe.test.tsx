import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { BuyerAvatar } from "../BuyerAvatar/BuyerAvatar";
import examples from "./avatarItems.examples.json";
import { getAvatarItems, putAvatarItems } from "./useAvatarItems";
import {
  avatarAlt,
  avatarLayers,
  BASE_HEDGEHOG,
  findItem,
  INCOMPATIBLE_SLOTS,
  isValidSet,
  removedMessage,
  toggle,
  WARDROBE,
  wear,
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
    const onBase = avatarLayers(["scarf"]).overlays[0]?.frame;
    const onBear = avatarLayers(["scarf", "hoodie-bear"]).overlays[0]?.frame;
    const onFrog = avatarLayers(["hoodie-frog", "scarf"]).overlays[0]?.frame;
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
      /<img[^>]*alt=""[^>]*data-item="scarf"[^>]*style="left:37%;top:46%;width:46%;transform:rotate\(-6deg\)"/,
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
