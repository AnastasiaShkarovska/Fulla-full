import baseHedgehog from "../../assets/avatar/hedgehog-avatar.png";
import beanieHat from "../../assets/avatar/wardrobe/beanie-hat.png";
import beanieHatThumb from "../../assets/avatar/wardrobe/beanie-hat-thumb.png";
import bow from "../../assets/avatar/wardrobe/bow.png";
import bowThumb from "../../assets/avatar/wardrobe/bow-thumb.png";
import cap from "../../assets/avatar/wardrobe/cap.png";
import coffee from "../../assets/avatar/wardrobe/coffee.png";
import coffeeThumb from "../../assets/avatar/wardrobe/coffee-thumb.png";
import crown from "../../assets/avatar/wardrobe/crown.png";
import crownThumb from "../../assets/avatar/wardrobe/crown-thumb.png";
import headphones from "../../assets/avatar/wardrobe/headphones.png";
import headphonesThumb from "../../assets/avatar/wardrobe/headphones-thumb.png";
import heartGlasses from "../../assets/avatar/wardrobe/heart-glasses.png";
import heartGlassesThumb from "../../assets/avatar/wardrobe/heart-glasses-thumb.png";
import fullaHedgehogBearHoodie from "../../assets/avatar/wardrobe/fulla-hedgehog-bear-hoodie.png";
import fullaHedgehogDino from "../../assets/avatar/wardrobe/fulla-hedgehog-dino.png";
import fullaHedgehogHoodie from "../../assets/avatar/wardrobe/fulla-hedgehog-hoodie.png";
import fullaHedgehogSneakers from "../../assets/avatar/wardrobe/fulla-hedgehog-sneakers.png";
import magicWand from "../../assets/avatar/wardrobe/magic-wand.png";
import magicWandThumb from "../../assets/avatar/wardrobe/magic-wand-thumb.png";
import mushroomHat from "../../assets/avatar/wardrobe/mushroom-hat.png";
import mushroomHatThumb from "../../assets/avatar/wardrobe/mushroom-hat-thumb.png";
import scarf from "../../assets/avatar/wardrobe/scarf.png";
import scarfThumb from "../../assets/avatar/wardrobe/scarf-thumb.png";
import sunglasses from "../../assets/avatar/wardrobe/sunglasses.png";
import wizardHat from "../../assets/avatar/wardrobe/wizard-hat.png";
import { wardrobeTexts as t } from "../messages.uk";

/**
 * «Гардероб їжачка» (ADR-0023): the static catalogue of items and the rules of wearing them.
 * The backend has the same IDs and slots (AvatarCatalog.java); both are
 * checked against avatarItems.examples.json. A new item = an entry here + its picture (+ the
 * line in AvatarCatalog.java and its names in messages.uk.ts); a new slot = an entry in SLOTS.
 *
 * Two kinds of items (README, «Гардероб їжачка»):
 * - overlay: a layer over the body (hat, glasses, scarf, coffee, magic wand). Its fit on each body (the plain hedgehog and
 *   each costume) is in `fits`: the picture of the item alone is moved, scaled and turned onto
 *   the body by fixed numbers written here; nothing else changes them.
 * - costume («готовий образ»): a whole hedgehog already dressed, one static picture; it replaces
 *   the body and nothing is drawn over it. Costumes are in the slot "look" and a look is always
 *   worn alone: putting it on takes everything else off, putting anything else on takes the look
 *   off (AvatarCatalog.problem: a look in a set of more than one item → 400).
 */

/** Where an item is worn. One item per slot; different slots always combine. */
export type SlotId = "look" | "neck" | "hand" | "eyes" | "head";

/**
 * Slots in drawing order (the first is drawn lowest): the ready-made look (it is the body, never
 * an overlay, and is worn alone; the hoodies are looks since 2026-12-03, so there is no "body"
 * slot any more), the scarf, the coffee in the hand, then the glasses and the hat. The glasses are under the hat: the brims of the
 * beanie and the mushroom hat (and the bow) cover the arm of the glasses.
 */
export const SLOTS: readonly SlotId[] = [
  "look",
  "neck",
  "hand",
  "eyes",
  "head",
];

/**
 * The fit of an overlay on one body, in % of the square canvas (512×512 pictures), so it works
 * at any avatar size: shift x/y of the overlay's box from the top-left corner, its width
 * (`scale`, 100 = the whole canvas; the height follows the square picture), its rotation in
 * degrees around its centre and its layer among the overlays (higher = drawn over; equal layers
 * keep the slot order of SLOTS).
 */
export interface Fit {
  x: number;
  y: number;
  scale: number;
  rotate: number;
  /** 0 when not set; 1 = over the other items, −1 = under them. */
  layer?: number;
}

/** The body an overlay sits on: the plain hedgehog or a costume (its item ID). */
export type BodyId = "base" | string;

interface ItemBase {
  id: string;
  slot: SlotId;
  /** The picture: the layer on the avatar (and the card's thumbnail when there is no `thumb`). */
  src: string;
  /** The thumbnail of the item's card in the wardrobe, when `src` does not suit it. */
  thumb?: string;
  /** Free for now (null, not shown); the model keeps room for a price in UAH. */
  priceUah: number | null;
}

/** The fits of one overlay by body: fixed in the catalogue. */
export type FitsByBody = Readonly<Partial<Record<BodyId, Fit>>>;

/** Drawn over the body. Without a fit for the current body it is not drawn. */
export interface OverlayItem extends ItemBase {
  kind: "overlay";
  fits: FitsByBody;
}

/** Replaces the picture of the hedgehog (another pose, already dressed). */
export interface CostumeItem extends ItemBase {
  kind: "costume";
}

export type WardrobeItem = OverlayItem | CostumeItem;

export const BASE_HEDGEHOG = baseHedgehog;

/** The catalogue, in the order of the cards on /account/hedgehog. */
export const WARDROBE: readonly WardrobeItem[] = [
  {
    id: "beanie-hat",
    slot: "head",
    kind: "overlay",
    src: beanieHat,
    thumb: beanieHatThumb,
    priceUah: null,
    // On the head, over the ear, above the eye; tilted with the head.
    fits: { base: { x: 36, y: 6, scale: 50, rotate: -4 } },
  },
  {
    id: "bow",
    slot: "head",
    kind: "overlay",
    src: bow,
    thumb: bowThumb,
    priceUah: null,
    fits: { base: { x: 38, y: 14, scale: 30, rotate: -14 } },
  },
  {
    id: "crown",
    slot: "head",
    kind: "overlay",
    src: crown,
    thumb: crownThumb,
    priceUah: null,
    fits: { base: { x: 48, y: 14, scale: 30, rotate: 4 } },
  },
  {
    id: "mushroom-hat",
    slot: "head",
    kind: "overlay",
    src: mushroomHat,
    thumb: mushroomHatThumb,
    priceUah: null,
    fits: { base: { x: 34, y: 10, scale: 54, rotate: -10 } },
  },
  {
    id: "wizard-hat",
    slot: "head",
    kind: "overlay",
    src: wizardHat,
    priceUah: null,
    // On the crown of the head (checked on a render, 2026-12-03): the brim's centre (≈ the
    // picture's centre, so the rotation turns around it) about over the eye, its lower edge ≈ 7%
    // above the eye's centre, the eye open, no gap over the head; tilted 12° towards the nose,
    // 0.85 of the earlier width (56). The back of the brim lies on the spines inside the
    // silhouette, so no mask: a mask-image that hid it also cut the left of the crown.
    fits: { base: { x: 44, y: 13.5, scale: 47.6, rotate: 12 } },
  },
  {
    id: "headphones",
    slot: "head",
    kind: "overlay",
    src: headphones,
    thumb: headphonesThumb,
    priceUah: null,
    fits: { base: { x: 40.6, y: 12.5, scale: 47.5, rotate: 0 } },
  },
  {
    id: "cap",
    slot: "head",
    kind: "overlay",
    src: cap,
    priceUah: null,
    fits: { base: { x: 32.7, y: 2.3, scale: 56.1, rotate: 0 } },
  },
  {
    id: "sunglasses",
    slot: "eyes",
    kind: "overlay",
    src: sunglasses,
    priceUah: null,
    // Over the eye, the bridge on the muzzle; under any hat.
    fits: { base: { x: 56, y: 30, scale: 36, rotate: 0 } },
  },
  // «Худі FULLA» is a ready-made look (2026-12-03), on the card where the old hoodie layer
  // (hoodie-fulla, removed) was.
  {
    id: "fulla-hedgehog-hoodie",
    slot: "look",
    kind: "costume",
    src: fullaHedgehogHoodie,
    priceUah: null,
  },
  // The next three pictures are drawn in place on the whole canvas: no shift, no scale.
  {
    id: "heart-glasses",
    slot: "eyes",
    kind: "overlay",
    src: heartGlasses,
    thumb: heartGlassesThumb,
    priceUah: null,
    fits: { base: { x: 0, y: 0, scale: 100, rotate: 0 } },
  },
  {
    id: "scarf",
    slot: "neck",
    kind: "overlay",
    src: scarf,
    thumb: scarfThumb,
    priceUah: null,
    fits: { base: { x: 0, y: 0, scale: 100, rotate: 0 } },
  },
  {
    id: "coffee",
    slot: "hand",
    kind: "overlay",
    src: coffee,
    thumb: coffeeThumb,
    priceUah: null,
    fits: { base: { x: 0, y: 0, scale: 100, rotate: 0 } },
  },
  {
    // In the paw like the coffee (the same slot: one takes the other off), the star up and
    // outwards, tilted as in the picture; about 1.3× the coffee's height. Not drawn on a
    // ready-made look (its only fit is on the plain hedgehog).
    id: "magic-wand",
    slot: "hand",
    kind: "overlay",
    src: magicWand,
    thumb: magicWandThumb,
    priceUah: null,
    fits: { base: { x: 48.5, y: 50.5, scale: 35.5, rotate: 0 } },
  },
  // Ready-made looks: one static picture each (512×512, transparent), worn alone; the card's
  // thumbnail is the same picture.
  {
    id: "fulla-hedgehog-dino",
    slot: "look",
    kind: "costume",
    src: fullaHedgehogDino,
    priceUah: null,
  },
  {
    id: "fulla-hedgehog-bear-hoodie",
    slot: "look",
    kind: "costume",
    src: fullaHedgehogBearHoodie,
    priceUah: null,
  },
  {
    // The plain hedgehog with the sneakers (sneakers.png) drawn on it, as one picture.
    id: "fulla-hedgehog-sneakers",
    slot: "look",
    kind: "costume",
    src: fullaHedgehogSneakers,
    priceUah: null,
  },
];

const BY_ID = new Map(WARDROBE.map((item) => [item.id, item]));

export function findItem(id: string): WardrobeItem | undefined {
  return BY_ID.get(id);
}

/** A text by item ID or slot; undefined for a new entry that has no text yet. */
function lookup(
  texts: Readonly<Record<string, string>>,
  key: string,
): string | undefined {
  return texts[key];
}

/** The item's name on its card («Шапка»); the ID if the texts have none. */
export function itemName(id: string): string {
  return lookup(t.itemNames, id) ?? id;
}

/**
 * Only known IDs, one per slot, in drawing order (what is sent and drawn); a ready-made look
 * alone. IDs removed from the
 * catalogue (hoodie-bear, hoodie-frog, hoodie-fulla) may still come from localStorage or the server: they are
 * dropped here, never drawn.
 */
export function normalizeItems(ids: readonly string[]): string[] {
  const bySlot = new Map<SlotId, string>();
  for (const id of ids) {
    const item = findItem(id);
    if (item) bySlot.set(item.slot, id);
  }
  // A ready-made look is worn alone (a stored set never mixes it with other items).
  const look = bySlot.get("look");
  if (look !== undefined) return [look];
  return SLOTS.flatMap((slot) => {
    const id = bySlot.get(slot);
    return id === undefined ? [] : [id];
  });
}

/**
 * The same rule as AvatarCatalog.problem on the backend: known IDs, one per slot, a ready-made
 * look only alone.
 */
export function isValidSet(ids: readonly string[]): boolean {
  const slots = new Set<SlotId>();
  for (const id of ids) {
    const item = findItem(id);
    if (!item || slots.has(item.slot)) return false;
    if (item.slot === "look" && ids.length > 1) return false;
    slots.add(item.slot);
  }
  return true;
}

/**
 * Puts the item on: it replaces the item of its slot (a crown takes the bow off). A ready-made
 * look takes everything off; any other item takes the look off.
 */
export function wear(current: readonly string[], id: string): string[] {
  const item = findItem(id);
  if (!item) return normalizeItems(current);
  if (item.slot === "look") return [id];
  const kept = normalizeItems(current).filter((worn) => {
    const slot = findItem(worn)?.slot;
    return slot !== item.slot && slot !== "look";
  });
  return normalizeItems([...kept, id]);
}

/** A card click: on if it was off, off if it was on. */
export function toggle(current: readonly string[], id: string): string[] {
  if (current.includes(id)) {
    return normalizeItems(current.filter((x) => x !== id));
  }
  return wear(current, id);
}

/** The body the items are worn on: the worn costume's ID, else "base". */
export function bodyOf(ids: readonly string[]): BodyId {
  const costume = normalizeItems(ids)
    .map(findItem)
    .find((item) => item?.kind === "costume");
  return costume?.id ?? "base";
}

/** The fit of an overlay on a body, from the catalogue; undefined = not drawn on it. */
export function fitOf(item: OverlayItem, bodyId: BodyId): Fit | undefined {
  return item.fits[bodyId];
}

/** What to draw: the body picture and the overlays on it, lowest first (by layer, then slot). */
export function avatarLayers(ids: readonly string[]): {
  body: string;
  bodyId: BodyId;
  overlays: { item: OverlayItem; fit: Fit }[];
} {
  const items = normalizeItems(ids)
    .map(findItem)
    .filter((item): item is WardrobeItem => item !== undefined);
  const costume = items.find((item) => item.kind === "costume");
  const bodyId: BodyId = costume?.id ?? "base";
  const overlays = items
    .flatMap((item) => {
      if (item.kind !== "overlay") return [];
      const fit = fitOf(item, bodyId);
      return fit ? [{ item, fit }] : [];
    })
    // Array.prototype.sort is stable: equal layers keep the slot order.
    .sort((a, b) => (a.fit.layer ?? 0) - (b.fit.layer ?? 0));
  return { body: costume?.src ?? BASE_HEDGEHOG, bodyId, overlays };
}

/** The alt of the avatar: «Аватар: їжачок» or «Аватар: їжачок у окулярах та короні». */
export function avatarAlt(ids: readonly string[]): string {
  const worn = normalizeItems(ids).map(
    (id) => lookup(t.itemWornIn, id) ?? itemName(id),
  );
  return worn.length === 0 ? t.avatarAlt : t.avatarAltWearing(worn);
}
