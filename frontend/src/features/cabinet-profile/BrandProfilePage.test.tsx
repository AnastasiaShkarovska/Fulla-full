import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import type { BrandProfileResponse } from "../../api/types";
import { brandProfileQueryKey } from "../../shared/brandProfile";
import { BrandProfilePage } from "./BrandProfilePage";
import { CONSENT_TEXT } from "./profileForm";

const activeProfile: BrandProfileResponse = {
  contactName: "Олена",
  name: "Лляна",
  websiteUrl: "https://lileya.com.ua",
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
};

const consentedProfile: BrandProfileResponse = {
  ...activeProfile,
  consentGiven: true,
  consentGivenAt: "2026-11-23T10:00:00Z",
  consentText: CONSENT_TEXT,
  state: "CONSENTED",
};

/** Renders /brand/profile as after a page load: the profile comes only from GET (the cache). */
function render(profile: BrandProfileResponse): string {
  const client = new QueryClient();
  client.setQueryData(brandProfileQueryKey, profile);
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/brand/profile"]}>
        <BrandProfilePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function checkbox(html: string): string {
  const match = html.match(/<input[^>]*type="checkbox"[^>]*>/);
  if (!match) throw new Error("no checkbox");
  return match[0];
}

describe("/brand/profile consent", () => {
  it("after a reload with saved consent the box is ticked and disabled", () => {
    const html = render(consentedProfile);
    expect(checkbox(html)).toContain('checked=""');
    expect(checkbox(html)).toContain('disabled=""');
    expect(html).toContain("Згоду надано 23.11.2026");
  });

  it("without consent the box is unticked and can be ticked", () => {
    const html = render(activeProfile);
    expect(checkbox(html)).not.toContain("checked");
    expect(checkbox(html)).not.toContain("disabled");
    expect(html).not.toContain("Згоду надано");
  });

  it("without a saved name the box is disabled with a hint", () => {
    const html = render({ ...activeProfile, name: null, state: "INCOMPLETE" });
    expect(checkbox(html)).toContain('disabled=""');
    expect(html).toContain("Спочатку збережіть назву бренду");
  });
});

describe("/brand/profile without «Контактна особа» (2026-12-02)", () => {
  it("has no such field; the brand name is the first one", () => {
    const html = render(activeProfile);
    expect(html).not.toContain("Контактна особа");
    expect(html).not.toContain('id="contactName"');
    expect(html.slice(html.indexOf("<form"))).toMatch(
      /^<form[^>]*><div><label for="name">Назва бренду<\/label>/,
    );
  });
});

describe("/brand/profile «Фото для банера» (heroPhotoUrl)", () => {
  it("an optional https field with its hint", () => {
    const empty = render(activeProfile);
    expect(empty).toContain(
      '<label for="heroPhotoUrl">Фото для банера</label>',
    );
    const input = (html: string) =>
      html.match(/<input[^>]*id="heroPhotoUrl"[^>]*>/)?.[0] ?? "";
    expect(input(empty)).toContain('type="url"');
    expect(input(empty)).toContain('aria-describedby="heroPhotoUrl-hint"');
    expect(input(empty)).not.toContain("required");
    // The value is set by react-hook-form after mounting (uncontrolled): the stored photo
    // comes from toBrandProfileFormValues (profileForm.test.ts).
  });
});
