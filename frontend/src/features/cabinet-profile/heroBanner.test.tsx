import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import type { BrandCard, BrandProfileResponse } from "../../api/types";
import { ApiError } from "../../api/client";
import { heroBannerTexts as t } from "../../shared/messages";
import * as en from "../../shared/messages.en";
import { brandProductsKey } from "../cabinet-products/queries";
import {
  HeroBannerField,
  ModeChooser,
  modeIndexForKey,
  previewSlide,
} from "./HeroBannerField";
import {
  EMPTY_SLOT,
  heroSaveErrors,
  heroSizeProblem,
  heroSlotProblems,
  heroStateOf,
  toHeroBannerRequest,
  uploadedImageUrl,
  type HeroSlot,
} from "./heroBanner";

const profile: BrandProfileResponse = {
  contactName: "Олена",
  name: "Лляна",
  websiteUrl: "https://lileya.com.ua",
  logoImageId: "6b1f0a52-1111-4a4a-9b9b-000000000001",
  logoUrl: null,
  consentGiven: true,
  logoDisplayUrl: null,
  consentGivenAt: "2026-11-23T10:00:00Z",
  consentText: null,
  state: "CONSENTED",
  feedUrl: null,
  siteDomain: null,
  siteVerifiedAt: null,
  verificationToken: null,
  heroMode: "AUTO",
  heroPhotoUrl: null,
  heroPhotoUrl2: null,
};

const url = (value: string): HeroSlot => ({ kind: "url", url: value });
const WIDE = "https://cdn.lileya.ua/wide.jpg";
const LEFT = "https://cdn.lileya.ua/left.jpg";
const RIGHT = "/api/images/6b1f0a52-1111-4a4a-9b9b-000000000002";

describe("«Банер на головній»: the size check in the browser (ADR-0032)", () => {
  it("WIDE: a landscape of at least 1800×1200", () => {
    expect(heroSizeProblem("WIDE", { width: 1800, height: 1200 })).toBeNull();
    expect(heroSizeProblem("WIDE", { width: 4000, height: 2000 })).toBeNull();
    expect(heroSizeProblem("WIDE", { width: 1600, height: 1000 })).toBe(
      t.wideTooSmall(1600, 1000),
    );
    expect(heroSizeProblem("WIDE", { width: 1800, height: 1199 })).toBe(
      t.wideTooSmall(1800, 1199),
    );
    expect(heroSizeProblem("WIDE", { width: 2000, height: 2400 })).toBe(
      t.wideNotLandscape,
    );
    expect(heroSizeProblem("WIDE", { width: 2000, height: 2000 })).toBe(
      t.wideNotLandscape,
    );
  });

  it("PAIR: a portrait of at least 900×1200", () => {
    expect(heroSizeProblem("PAIR", { width: 900, height: 1200 })).toBeNull();
    expect(heroSizeProblem("PAIR", { width: 800, height: 1200 })).toBe(
      t.pairTooSmall(800, 1200),
    );
    expect(heroSizeProblem("PAIR", { width: 1800, height: 1200 })).toBe(
      t.pairNotPortrait,
    );
  });

  it("a photo that can't be opened is refused", () => {
    expect(heroSizeProblem("PAIR", null)).toBe(t.loadFailed);
    expect(heroSizeProblem("WIDE", { width: 0, height: 0 })).toBe(t.loadFailed);
  });

  it("the texts say the numbers in both languages", () => {
    expect(t.wideTooSmall(1600, 1000)).toContain("1600×1000");
    expect(t.wideTooSmall(1600, 1000)).toContain("1800×1200");
    expect(en.heroBannerTexts.pairTooSmall(800, 1000)).toContain("900×1200");
  });
});

describe("«Банер на головній»: nothing is sent until the slots of the mode are fine", () => {
  const sizes = new Map([
    [WIDE, { width: 2400, height: 1600 }],
    [LEFT, { width: 1000, height: 1400 }],
    [RIGHT, { width: 600, height: 800 }],
  ]);
  const sizeOf = (value: string) => sizes.get(value);

  it("AUTO needs nothing", () => {
    expect(heroSlotProblems("AUTO", [EMPTY_SLOT, EMPTY_SLOT], sizeOf)).toEqual([
      null,
      null,
    ]);
  });

  it("WIDE: its one photo, landscape and large enough", () => {
    expect(heroSlotProblems("WIDE", [EMPTY_SLOT, EMPTY_SLOT], sizeOf)).toEqual([
      t.needPhoto,
      null,
    ]);
    expect(heroSlotProblems("WIDE", [url(WIDE), EMPTY_SLOT], sizeOf)).toEqual([
      null,
      null,
    ]);
    expect(heroSlotProblems("WIDE", [url(LEFT), EMPTY_SLOT], sizeOf)).toEqual([
      t.wideNotLandscape,
      null,
    ]);
  });

  it("PAIR: both, portrait, large enough, different", () => {
    expect(heroSlotProblems("PAIR", [url(LEFT), EMPTY_SLOT], sizeOf)).toEqual([
      null,
      t.needPhoto,
    ]);
    expect(heroSlotProblems("PAIR", [url(LEFT), url(RIGHT)], sizeOf)).toEqual([
      null,
      t.pairTooSmall(600, 800),
    ]);
    expect(heroSlotProblems("PAIR", [url(LEFT), url(LEFT)], sizeOf)).toEqual([
      null,
      t.samePhoto,
    ]);
    const big = new Map([[RIGHT, { width: 900, height: 1200 }]]);
    expect(
      heroSlotProblems("PAIR", [url(LEFT), url(RIGHT)], (value) =>
        value === LEFT ? sizes.get(LEFT) : big.get(value),
      ),
    ).toEqual([null, null]);
  });

  it("a size not measured yet is no problem yet (measured again on «Зберегти»)", () => {
    expect(
      heroSlotProblems("PAIR", [url(LEFT), url(RIGHT)], () => undefined),
    ).toEqual([null, null]);
  });
});

describe("«Банер на головній»: the request", () => {
  it("WIDE sends the first photo, keeps the second; AUTO keeps both; PAIR sends both in order", () => {
    expect(toHeroBannerRequest(profile, "WIDE", [WIDE, null])).toMatchObject({
      heroMode: "WIDE",
      heroPhotoUrl: WIDE,
      heroPhotoUrl2: null,
    });
    expect(toHeroBannerRequest(profile, "AUTO", [WIDE, LEFT])).toMatchObject({
      heroMode: "AUTO",
      heroPhotoUrl: null,
      heroPhotoUrl2: null,
    });
    expect(toHeroBannerRequest(profile, "PAIR", [RIGHT, LEFT])).toMatchObject({
      heroMode: "PAIR",
      heroPhotoUrl: RIGHT,
      heroPhotoUrl2: LEFT,
    });
  });

  it("the rest of the profile as the server has it; no store cities, no external logo", () => {
    const request = toHeroBannerRequest(profile, "WIDE", [WIDE, null]);
    expect(request).toMatchObject({
      name: "Лляна",
      websiteUrl: "https://lileya.com.ua",
      feedUrl: null,
      logoImageId: profile.logoImageId,
      logoUrl: null,
      consentGiven: true,
    });
    expect(request).not.toHaveProperty("storeCities");
  });

  it("an uploaded photo is /api/images/<id>", () => {
    expect(uploadedImageUrl("abc")).toBe("/api/images/abc");
  });

  it("the stored mode and photos fill the block", () => {
    expect(
      heroStateOf({
        ...profile,
        heroMode: "PAIR",
        heroPhotoUrl: LEFT,
        heroPhotoUrl2: RIGHT,
      }),
    ).toEqual({ mode: "PAIR", slots: [url(LEFT), url(RIGHT)] });
    expect(heroStateOf({ ...profile, heroMode: undefined })).toEqual({
      mode: "AUTO",
      slots: [EMPTY_SLOT, EMPTY_SLOT],
    });
  });

  it("400 PROFILE_INVALID on a photo → its text by that slot", () => {
    const error = new ApiError(400, "PROFILE_INVALID", {
      heroPhotoUrl2: "PROFILE_INVALID",
    });
    expect(heroSaveErrors(error)).toEqual({
      slots: [null, t.invalid],
      form: null,
    });
  });
});

describe("«Банер на головній»: the mode cards (radio group)", () => {
  it("arrows move round and round, Home / End jump, Space / Enter choose", () => {
    expect(modeIndexForKey("ArrowRight", 0, 3)).toBe(1);
    expect(modeIndexForKey("ArrowDown", 2, 3)).toBe(0);
    expect(modeIndexForKey("ArrowLeft", 0, 3)).toBe(2);
    expect(modeIndexForKey("ArrowUp", 1, 3)).toBe(0);
    expect(modeIndexForKey("Home", 2, 3)).toBe(0);
    expect(modeIndexForKey("End", 0, 3)).toBe(2);
    expect(modeIndexForKey(" ", 1, 3)).toBe(1);
    expect(modeIndexForKey("Enter", 1, 3)).toBe(1);
    expect(modeIndexForKey("a", 1, 3)).toBeNull();
  });

  it("three radios with name, mini scheme and caption; one tab stop on the chosen one", () => {
    const html = renderToString(
      <ModeChooser mode="WIDE" onChoose={() => {}} />,
    );
    expect(html).toContain('role="radiogroup"');
    expect(html.match(/role="radio"/g)).toHaveLength(3);
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
    expect(html).toMatch(/role="radio" aria-checked="true"[^>]*tabindex="0"/);
    expect(html).toContain(t.modes.AUTO.name);
    expect(html).toContain(t.modes.WIDE.caption);
    expect(html).toContain(t.modes.PAIR.caption);
    expect(html).toContain("FULLA обере сама");
    expect(html).toContain("Два вертикальні");
    expect(html.match(/data-mode="(AUTO|WIDE|PAIR)"/g)).toHaveLength(3);
  });
});

function render(stored: BrandProfileResponse, products: BrandCard[] = []) {
  const client = new QueryClient();
  client.setQueryData(brandProductsKey, products);
  return renderToString(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <HeroBannerField profile={stored} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

const card = (id: string, status: "PUBLISHED" | "DRAFT"): BrandCard =>
  ({
    id,
    name: `Сукня ${id}`,
    brandName: "Лляна",
    priceUah: 2400,
    photoUrl: `https://cdn.lileya.ua/${id}.jpg`,
    productUrl: "https://lileya.com.ua/x",
    category: "dresses",
    photoImageId: null,
    status,
    publishedAt: null,
    createdAt: "2026-12-01T10:00:00Z",
  }) as BrandCard;

describe("«Банер на головній»: the block", () => {
  it("AUTO: no slots, only the hint; the preview shows the products' photos", () => {
    const html = render(profile, [card("a", "PUBLISHED"), card("b", "DRAFT")]);
    expect(html).toContain("Банер на головній");
    expect(html).toContain(t.subtitle);
    expect(html).toContain(t.autoHint);
    expect(html).not.toContain('type="file"');
    expect(html).toContain('data-hero-mode="auto"');
    expect(html).toContain("https://cdn.lileya.ua/a.jpg");
    // drafts are never on the banner
    expect(html).not.toContain("https://cdn.lileya.ua/b.jpg");
    expect(html).toContain(">Зберегти<");
  });

  it("WIDE: one upload slot; the preview is the WIDE slide", () => {
    const html = render({ ...profile, heroMode: "WIDE", heroPhotoUrl: WIDE });
    expect(html.match(/type="file"/g)).toHaveLength(1);
    expect(html).toContain(t.slotWide);
    expect(html).toContain(t.replace);
    expect(html).toContain(t.removeLabel(t.slotWide));
    expect(html).not.toContain(t.pickFromProducts);
    expect(html).toContain('data-hero-mode="wide"');
  });

  it("PAIR: two slots, each with upload and «Обрати з моїх товарів»", () => {
    const html = render({ ...profile, heroMode: "PAIR", heroPhotoUrl: LEFT });
    expect(html.match(/type="file"/g)).toHaveLength(2);
    expect(html.match(new RegExp(t.pickFromProducts, "g"))).toHaveLength(2);
    expect(html).toContain(t.slotEmpty);
    // the second photo is missing: the preview falls back to AUTO, as the home page would
    expect(html).toContain('data-hero-mode="auto"');
  });

  it("the preview slide: WIDE / PAIR with the slots' photos, AUTO without them", () => {
    const products = [card("a", "PUBLISHED")];
    expect(
      previewSlide(profile, products, "WIDE", [url(WIDE), EMPTY_SLOT]).own,
    ).toEqual({
      layout: "wide",
      photos: [WIDE],
    });
    expect(
      previewSlide(profile, products, "PAIR", [url(RIGHT), url(LEFT)]).own,
    ).toEqual({ layout: "pair", photos: [RIGHT, LEFT] });
    const auto = previewSlide(profile, products, "AUTO", [
      url(WIDE),
      EMPTY_SLOT,
    ]);
    expect(auto.own).toBeNull();
    expect(auto.photos).toEqual(["https://cdn.lileya.ua/a.jpg"]);
    expect(auto.label).toBe("Лляна");
  });
});
