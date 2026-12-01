import baseHedgehog from "../../assets/avatar/hedgehog-avatar.png";
import beanieHat from "../../assets/avatar/wardrobe/beanie-hat.png";
import bearHoodie from "../../assets/avatar/wardrobe/hedgehog-bear-hoodie.png";
import frogHoodie from "../../assets/avatar/wardrobe/hedgehog-frog-hoodie.png";
import scarf from "../../assets/avatar/wardrobe/scarf.png";
import { wardrobeTexts as t } from "../messages.uk";

/**
 * «Гардероб їжачка» (ADR-0023): the static catalogue of items and the rules of wearing them.
 * The backend has the same IDs, slots and incompatible slots (AvatarCatalog.java); both are
 * checked against avatarItems.examples.json. A new item = an entry here + its picture (+ the
 * line in AvatarCatalog.java and its names in messages.uk.ts); a new slot = an entry in SLOTS.
 *
 * Two kinds of items (README, «Гардероб їжачка»):
 * - overlay: a layer over the body (hat, scarf). Its fit on each body (the plain hedgehog and
 *   each costume) is in `fits`. A picture drawn on the same 512×512 canvas and pose as the
 *   body needs no fitting: CANVAS_FIT (0/0/100%/0°). A picture of the item alone is moved,
 *   scaled and turned onto the body; the dev-only fit editor on /account/hedgehog finds the
 *   numbers («Налаштувати посадку» → «Скопіювати налаштування» → paste here).
 * - costume: a whole hedgehog already dressed; it replaces the body.
 */

/** Where an item is worn. One item per slot. */
export type SlotId = "head" | "neck" | "costume";

/**
 * Slots in drawing order (the first is drawn lowest). The costume replaces the hedgehog
 * itself, so it is the body under every overlay.
 */
export const SLOTS: readonly SlotId[] = ["costume", "neck", "head"];

/** Slots that never combine: wearing one takes the other off (the hood leaves no room for a hat). */
export const INCOMPATIBLE_SLOTS: readonly (readonly [SlotId, SlotId])[] = [
  ["head", "costume"],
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

/** The fit of a picture drawn on the body's own canvas and pose: no shift, no scaling. */
export const CANVAS_FIT: Fit = { x: 0, y: 0, scale: 100, rotate: 0 };

/** The body an overlay sits on: the plain hedgehog or a costume (its item ID). */
export type BodyId = "base" | string;

interface ItemBase {
  id: string;
  slot: SlotId;
  /** The picture (also the thumbnail of the item's card). */
  src: string;
  /** Free for now (null, not shown); the model keeps room for a price in UAH. */
  priceUah: number | null;
}

/** Fits of overlays by item ID, then body: the catalogue's own, or the fit editor's changes. */
export type FitsByBody = Readonly<Partial<Record<BodyId, Fit>>>;
export type FitOverrides = Readonly<Record<string, FitsByBody>>;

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
    priceUah: null,
    // On the head, over the ear, above the eye; tilted with the head. Not on the hoodies (the
    // slots do not combine).
    fits: { base: { x: 43, y: 8, scale: 47, rotate: 14 } },
  },
  {
    id: "scarf",
    slot: "neck",
    kind: "overlay",
    src: scarf,
    priceUah: null,
    // Wrapped round the neck right under the muzzle, tilted along the line of the neck; on a
    // hoodie at the lower edge of the hood. Each body has its own pose, so its own fit.
    fits: {
      base: { x: 43, y: 44, scale: 48, rotate: -16 },
      "hoodie-bear": { x: 40, y: 44, scale: 50, rotate: -12 },
      "hoodie-frog": { x: 38, y: 45, scale: 52, rotate: -12 },
    },
  },
  {
    id: "hoodie-bear",
    slot: "costume",
    kind: "costume",
    src: bearHoodie,
    priceUah: null,
  },
  {
    id: "hoodie-frog",
    slot: "costume",
    kind: "costume",
    src: frogHoodie,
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

/** Only known IDs, one per slot, in drawing order (what is sent and drawn). */
export function normalizeItems(ids: readonly string[]): string[] {
  const bySlot = new Map<SlotId, string>();
  for (const id of ids) {
    const item = findItem(id);
    if (item) bySlot.set(item.slot, id);
  }
  return SLOTS.flatMap((slot) => {
    const id = bySlot.get(slot);
    return id === undefined ? [] : [id];
  });
}

/** The same rule as AvatarCatalog.problem on the backend: known IDs, one per slot, no conflicts. */
export function isValidSet(ids: readonly string[]): boolean {
  const slots = new Set<SlotId>();
  for (const id of ids) {
    const item = findItem(id);
    if (!item || slots.has(item.slot)) return false;
    slots.add(item.slot);
  }
  return !INCOMPATIBLE_SLOTS.some(([a, b]) => slots.has(a) && slots.has(b));
}

export interface WearResult {
  items: string[];
  /** Items taken off because their slot does not combine with the new one (for aria-live). */
  removed: string[];
}

/** Puts the item on: replaces the item of its slot and takes off the ones it does not combine with. */
export function wear(current: readonly string[], id: string): WearResult {
  const item = findItem(id);
  if (!item) return { items: normalizeItems(current), removed: [] };
  const clashing = new Set<SlotId>(
    INCOMPATIBLE_SLOTS.flatMap(([a, b]) =>
      a === item.slot ? [b] : b === item.slot ? [a] : [],
    ),
  );
  const kept: string[] = [];
  const removed: string[] = [];
  for (const worn of normalizeItems(current)) {
    const slot = findItem(worn)?.slot;
    if (slot === item.slot) continue;
    if (slot !== undefined && clashing.has(slot)) removed.push(worn);
    else kept.push(worn);
  }
  return { items: normalizeItems([...kept, id]), removed };
}

/** A card click: on if it was off, off if it was on. */
export function toggle(current: readonly string[], id: string): WearResult {
  if (current.includes(id)) {
    return {
      items: normalizeItems(current.filter((x) => x !== id)),
      removed: [],
    };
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

/** The fit of an overlay on a body: the override if there is one, else the catalogue's. */
export function fitOf(
  item: OverlayItem,
  bodyId: BodyId,
  overrides: FitOverrides = {},
): Fit | undefined {
  return overrides[item.id]?.[bodyId] ?? item.fits[bodyId];
}

/**
 * What to draw: the body picture and the overlays on it, lowest first (by layer, then slot).
 * `overrides` are the fit editor's unsaved changes (dev only); none in production.
 */
export function avatarLayers(
  ids: readonly string[],
  overrides: FitOverrides = {},
): {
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
      const fit = fitOf(item, bodyId, overrides);
      return fit ? [{ item, fit }] : [];
    })
    // Array.prototype.sort is stable: equal layers keep the slot order.
    .sort((a, b) => (a.fit.layer ?? 0) - (b.fit.layer ?? 0));
  return { body: costume?.src ?? BASE_HEDGEHOG, bodyId, overlays };
}

/** One decimal place, as typed in the catalogue. */
function round(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * The catalogue entry's `fits` of an overlay with the editor's changes, as pretty JSON to paste
 * into WARDROBE: every body the item has a fit for (the catalogue's or a changed one).
 */
export function fitsJson(
  item: OverlayItem,
  overrides: FitOverrides = {},
): string {
  const bodies = [
    ...new Set([
      ...Object.keys(item.fits),
      ...Object.keys(overrides[item.id] ?? {}),
    ]),
  ];
  const fits: Record<string, Fit> = {};
  for (const body of bodies) {
    const fit = fitOf(item, body, overrides);
    if (fit === undefined) continue;
    fits[body] = {
      x: round(fit.x),
      y: round(fit.y),
      scale: round(fit.scale),
      rotate: round(fit.rotate),
      ...(fit.layer !== undefined && fit.layer !== 0
        ? { layer: fit.layer }
        : {}),
    };
  }
  return JSON.stringify({ id: item.id, kind: item.kind, fits }, null, 2);
}

/** The alt of the avatar: «Аватар: їжачок» or «Аватар: їжачок у худі-жабці та шарфі». */
export function avatarAlt(ids: readonly string[]): string {
  const worn = normalizeItems(ids).map(
    (id) => lookup(t.itemWornIn, id) ?? itemName(id),
  );
  return worn.length === 0 ? t.avatarAlt : t.avatarAltWearing(worn);
}

/** The aria-live line after a click: which item came off because of the new one. */
export function removedMessage(removed: readonly string[]): string | null {
  const slots = removed
    .map((id) => findItem(id)?.slot)
    .filter((slot): slot is SlotId => slot !== undefined);
  if (slots.length === 0) return null;
  const lines = slots.flatMap((slot) => {
    const line = lookup(t.removedBecauseOf, slot);
    return line === undefined ? [] : [line];
  });
  return lines.length === 0 ? null : lines.join(" ");
}
