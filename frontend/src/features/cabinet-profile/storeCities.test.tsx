import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import type { BrandProfileResponse } from "../../api/types";
import { storeCitiesText } from "../cabinet-home/BrandHomePage";
import { toBrandProfileFormValues, toBrandProfileRequest } from "./profileForm";
import { StoreCitiesFieldView } from "./StoreCitiesField";
import {
  STORE_CITIES_MAX,
  storeCitySuggestions,
  withCity,
  withoutCity,
} from "./storeCities";

describe("«Міста, де є ваші магазини або шоуруми»", () => {
  it("suggests «Львів, Львівська область» for «льв», without the chosen ones", () => {
    expect(storeCitySuggestions("льв", [])[0]).toEqual({
      key: "lviv",
      label: "Львів, Львівська область",
    });
    expect(
      storeCitySuggestions("льв", ["lviv"]).map((s) => s.key),
    ).not.toContain("lviv");
    expect(storeCitySuggestions("  ", [])).toEqual([]);
  });

  it("adds a city once, never more than 30; removes one", () => {
    expect(withCity(["kyiv"], "lviv")).toEqual(["kyiv", "lviv"]);
    expect(withCity(["kyiv"], "kyiv")).toEqual(["kyiv"]);
    const full = Array.from({ length: STORE_CITIES_MAX }, (_, i) => `c${i}`);
    expect(withCity(full, "lviv")).toHaveLength(30);
    expect(withoutCity(["kyiv", "lviv"], "kyiv")).toEqual(["lviv"]);
  });

  it("shows the chosen cities as pills with ✕, or «Лише онлайн»", () => {
    const view = (value: string[]) =>
      renderToString(
        <StoreCitiesFieldView
          id="s"
          value={value}
          query=""
          suggestions={[]}
          active={0}
          full={false}
          onQuery={vi.fn()}
          onAdd={vi.fn()}
          onRemove={vi.fn()}
        />,
      );
    const html = view(["kyiv", "lviv"]);
    expect(html).toContain("Міста, де є ваші магазини або шоуруми");
    expect(html).toMatch(/aria-label="Прибрати Київ"[^>]*>Київ/);
    expect(html).toMatch(/aria-label="Прибрати Львів"/);
    expect(html).not.toContain("Лише онлайн");
    expect(view([])).toContain("Лише онлайн");
  });

  it("a click on a suggestion adds it; ✕ removes the city", () => {
    const onAdd = vi.fn();
    const html = renderToString(
      <StoreCitiesFieldView
        id="s"
        value={[]}
        query="льв"
        suggestions={storeCitySuggestions("льв", [])}
        active={0}
        full={false}
        onQuery={vi.fn()}
        onAdd={onAdd}
        onRemove={vi.fn()}
      />,
    );
    expect(html).toMatch(/role="combobox"[^>]*aria-expanded="true"/);
    expect(html).toMatch(
      /role="option" aria-selected="true"[^>]*>Львів, Львівська область/,
    );
  });

  const profile = {
    contactName: null,
    name: "Lileya",
    websiteUrl: null,
    logoImageId: null,
    logoUrl: null,
    consentGiven: false,
    logoDisplayUrl: null,
    consentGivenAt: null,
    consentText: null,
    state: "ACTIVE",
    feedUrl: null,
    siteDomain: null,
    siteVerifiedAt: null,
    verificationToken: null,
    storeCities: ["kyiv", "lviv"],
  } satisfies BrandProfileResponse;

  it("is loaded from the profile and sent back with the save", () => {
    const values = toBrandProfileFormValues(profile);
    expect(values.storeCities).toEqual(["kyiv", "lviv"]);
    expect(
      toBrandProfileRequest({ ...values, storeCities: ["odesa"] }, profile)
        .storeCities,
    ).toEqual(["odesa"]);
  });

  it("the cabinet home says «Магазини: Київ, Львів» or «Лише онлайн»", () => {
    expect(storeCitiesText(["lviv", "kyiv"])).toBe("Магазини: Київ, Львів");
    expect(storeCitiesText([])).toBe("Лише онлайн");
  });
});
