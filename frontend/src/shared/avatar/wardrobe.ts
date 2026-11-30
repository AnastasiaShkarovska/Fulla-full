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
 * Place of an overlay on the avatar, in % of the square canvas (512×512 pictures), so it fits
 * any avatar size: left/top of the overlay's box, its width (height follows the square picture)
 * and its rotation in degrees.
 */
export interface Frame {
  left: number;
  top: number;
  width: number;
  rotate: number;
}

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

/** Drawn over the body. Without a frame for the current body it is not drawn. */
export interface OverlayItem extends ItemBase {
  kind: "overlay";
  frames: Readonly<Partial<Record<BodyId, Frame>>>;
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
    frames: { base: { left: 43, top: 8, width: 47, rotate: 14 } },
  },
  {
    id: "scarf",
    slot: "neck",
    kind: "overlay",
    src: scarf,
    priceUah: null,
    // Under the chin; each hoodie has its own pose, so its own place.
    frames: {
      base: { left: 37, top: 46, width: 46, rotate: -6 },
      "hoodie-bear": { left: 30, top: 52, width: 48, rotate: 0 },
      "hoodie-frog": { left: 25, top: 55, width: 52, rotate: 0 },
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

/** What to draw: the body picture and the overlays on it, lowest first. */
export function avatarLayers(ids: readonly string[]): {
  body: string;
  overlays: { item: OverlayItem; frame: Frame }[];
} {
  const items = normalizeItems(ids)
    .map(findItem)
    .filter((item): item is WardrobeItem => item !== undefined);
  const costume = items.find((item) => item.kind === "costume");
  const bodyId: BodyId = costume?.id ?? "base";
  const overlays = items.flatMap((item) => {
    if (item.kind !== "overlay") return [];
    const frame = item.frames[bodyId];
    return frame ? [{ item, frame }] : [];
  });
  return { body: costume?.src ?? BASE_HEDGEHOG, overlays };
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
