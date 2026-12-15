import type {
  BrandProfileRequest,
  BrandProfileResponse,
  HeroMode,
} from "../../api/types";
import { toFormErrors } from "../../shared/errors";
import { heroBannerTexts as t, messages } from "../../shared/messages";

/*
 * «Банер на головній» (HeroBannerField.tsx, ADR-0032): the pure part — the modes, the photo
 * slots, the size check in the browser and the PUT /api/brand/profile body. Tested in
 * heroBanner.test.ts.
 */

/** The modes in the order of the three cards. */
export const HERO_MODES: readonly HeroMode[] = ["AUTO", "WIDE", "PAIR"];

/** How many photo slots a mode shows: AUTO none, WIDE one, PAIR two. */
export const HERO_SLOTS: Record<HeroMode, 0 | 1 | 2> = {
  AUTO: 0,
  WIDE: 1,
  PAIR: 2,
};

/** The smallest photo each own mode takes, in pixels (the captions of the cards say it). */
export const HERO_MIN_SIZE = {
  WIDE: { width: 1800, height: 1200 },
  PAIR: { width: 900, height: 1200 },
} as const;

/**
 * A photo slot: empty, a stored address (the saved photo or a product's photo, `https://` or
 * `/api/images/…`), or a file chosen on this device (uploaded on «Зберегти»; `previewUrl` is its
 * object URL).
 */
export type HeroSlot =
  | { kind: "empty" }
  | { kind: "url"; url: string }
  | { kind: "file"; file: File; previewUrl: string };

export type HeroSlots = readonly [HeroSlot, HeroSlot];

export const EMPTY_SLOT: HeroSlot = { kind: "empty" };

export type ImageSize = { width: number; height: number };

/** The address to show (and measure) for a slot; null for an empty one. */
export function slotUrl(slot: HeroSlot): string | null {
  if (slot.kind === "url") return slot.url;
  if (slot.kind === "file") return slot.previewUrl;
  return null;
}

/** The mode and the slots as the server has them. */
export function heroStateOf(profile: BrandProfileResponse): {
  mode: HeroMode;
  slots: HeroSlots;
} {
  const slot = (url: string | null | undefined): HeroSlot =>
    url ? { kind: "url", url } : EMPTY_SLOT;
  return {
    mode: profile.heroMode ?? "AUTO",
    slots: [slot(profile.heroPhotoUrl), slot(profile.heroPhotoUrl2)],
  };
}

/**
 * What is wrong with a photo of an own mode, by its natural size: null = fine. WIDE wants a
 * landscape ≥ 1800×1200, PAIR a portrait ≥ 900×1200; a photo that could not be opened (null)
 * is refused too.
 */
export function heroSizeProblem(
  mode: "WIDE" | "PAIR",
  size: ImageSize | null,
): string | null {
  if (size === null || size.width <= 0 || size.height <= 0) {
    return t.loadFailed;
  }
  const min = HERO_MIN_SIZE[mode];
  if (mode === "WIDE") {
    if (size.width <= size.height) return t.wideNotLandscape;
    if (size.width < min.width || size.height < min.height) {
      return t.wideTooSmall(size.width, size.height);
    }
    return null;
  }
  if (size.height <= size.width) return t.pairNotPortrait;
  if (size.width < min.width || size.height < min.height) {
    return t.pairTooSmall(size.width, size.height);
  }
  return null;
}

/**
 * The problem of each slot the mode uses, before anything is sent: a missing photo, the size
 * (when it is measured; `undefined` = not yet), the same photo twice in PAIR. [null, null] =
 * ready to save.
 */
export function heroSlotProblems(
  mode: HeroMode,
  slots: HeroSlots,
  sizeOf: (url: string) => ImageSize | null | undefined,
): [string | null, string | null] {
  const problems: [string | null, string | null] = [null, null];
  if (mode === "AUTO") return problems;
  for (let index = 0; index < HERO_SLOTS[mode]; index += 1) {
    const url = slotUrl(slots[index]!);
    if (url === null) {
      problems[index] = t.needPhoto;
      continue;
    }
    const size = sizeOf(url);
    if (size !== undefined) problems[index] = heroSizeProblem(mode, size);
  }
  if (
    mode === "PAIR" &&
    problems[1] === null &&
    slotUrl(slots[0]) !== null &&
    sameSlot(slots[0], slots[1])
  ) {
    problems[1] = t.samePhoto;
  }
  return problems;
}

function sameSlot(a: HeroSlot, b: HeroSlot): boolean {
  if (a.kind === "file" && b.kind === "file") return a.file === b.file;
  return slotUrl(a) === slotUrl(b);
}

/**
 * PUT /api/brand/profile that saves only the hero slide: the rest of the profile exactly as the
 * server has it (PUT replaces it; like toConsentRequest), the store cities left out (kept).
 * `urls` are the slots' final addresses (files already uploaded): WIDE sends the first, PAIR
 * both; AUTO sends none, so the stored photos stay for a later return to the brand's own mode.
 */
export function toHeroBannerRequest(
  profile: BrandProfileResponse,
  mode: HeroMode,
  urls: readonly [string | null, string | null],
): BrandProfileRequest {
  return {
    name: profile.name ?? "",
    websiteUrl: profile.websiteUrl,
    feedUrl: profile.feedUrl,
    logoImageId: profile.logoImageId,
    // The profile only uploads logos; an external one is never sent back.
    logoUrl: null,
    consentGiven: profile.consentGiven,
    heroMode: mode,
    heroPhotoUrl: mode === "AUTO" ? null : (urls[0] ?? ""),
    heroPhotoUrl2: mode === "PAIR" ? (urls[1] ?? "") : null,
  };
}

/** The address of an uploaded image (POST /api/images → { id }). */
export function uploadedImageUrl(id: string): string {
  return `/api/images/${id}`;
}

/** The texts of a refused save: by slot (heroPhotoUrl, heroPhotoUrl2) and for the block. */
export function heroSaveErrors(error: unknown): {
  slots: [string | null, string | null];
  form: string | null;
} {
  const { fields, form } = toFormErrors(error, {
    heroPhotoUrl: "heroPhotoUrl",
    heroPhotoUrl2: "heroPhotoUrl2",
    heroMode: "heroMode",
  } as const);
  const text = (code: (typeof fields)["heroPhotoUrl"]) =>
    code === undefined
      ? null
      : code === "PROFILE_INVALID"
        ? t.invalid
        : messages[code];
  const slots: [string | null, string | null] = [
    text(fields.heroPhotoUrl),
    text(fields.heroPhotoUrl2),
  ];
  const modeText = text(fields.heroMode);
  return {
    slots,
    form: form !== null ? messages[form] : modeText,
  };
}

/** The natural size of a picture, in the browser; null when it can't be opened. */
export function measureImage(url: string): Promise<ImageSize | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () =>
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => resolve(null);
    image.src = url;
  });
}
