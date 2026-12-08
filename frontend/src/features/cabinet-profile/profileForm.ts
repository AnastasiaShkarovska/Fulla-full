import { z } from "zod";
import type {
  BrandProfileRequest,
  BrandProfileResponse,
} from "../../api/types";
import { toFormErrors } from "../../shared/errors";
import {
  brandNameInvalidMessage,
  heroPhotoTexts,
  messages,
  storeCitiesTexts,
  websiteUrlInvalidMessage,
} from "../../shared/messages.uk";
import {
  brandNameSchema,
  optionalHeroPhotoUrl,
  optionalWebsiteUrl,
} from "../../shared/validation";

/** Label of the consent checkbox — exact text from US-22.2 CL, do not reword. */
export const CONSENT_TEXT =
  "Я надаю згоду платформі FULLA на демонстрацію логотипа, фотографій та інформації про товари мого бренду";

/**
 * The profile form: the brand name (US-22.1) and the consent (US-22.2). The consent is not
 * required to save: a name-only save is valid (Incomplete → Active); it is required to publish.
 */
export const brandProfileFormSchema = brandNameSchema.extend({
  /** «Сайт бренду»: entered at registration (US-21), editable here; empty = none. */
  websiteUrl: optionalWebsiteUrl,
  consentGiven: z.boolean(),
  /** Store cities (data-model.md §2.7): keys of the city directory, ≤ 30; [] = online only. */
  storeCities: z.array(z.string()).max(30),
  /** «Фото для банера»: the photo of the brand's hero slide on the home page; empty = none. */
  heroPhotoUrl: optionalHeroPhotoUrl,
});

export type BrandProfileForm = z.infer<typeof brandProfileFormSchema>;

/** Request field of PUT /api/brand/profile → the input that shows its error. */
export const profileFields = {
  name: "name",
  websiteUrl: "websiteUrl",
  consentGiven: "consentGiven",
  storeCities: "storeCities",
  heroPhotoUrl: "heroPhotoUrl",
} as const;

/** Form values as the server knows them: the checkbox is unchecked until consent is saved. */
export function toBrandProfileFormValues(
  profile: BrandProfileResponse,
): BrandProfileForm {
  return {
    name: profile.name ?? "",
    websiteUrl: profile.websiteUrl ?? "",
    consentGiven: profile.consentGiven,
    storeCities: profile.storeCities ?? [],
    heroPhotoUrl: profile.heroPhotoUrl ?? "",
  };
}

/**
 * Body of PUT /api/brand/profile. The logo: the uploaded image chosen in «Логотип»
 * (`logoImageId`; null removes it), else the loaded one; an external `logoUrl` is never sent.
 * Consent already saved on the server is always sent as `true`: the brand cannot withdraw it
 * (INV-09), so the form never sends a withdrawal.
 */
export function toBrandProfileRequest(
  values: BrandProfileForm,
  profile: BrandProfileResponse,
  logoImageId: string | null = profile.logoImageId,
): BrandProfileRequest {
  return {
    name: values.name,
    // PUT replaces the profile: an empty field clears the website.
    websiteUrl: values.websiteUrl === "" ? null : values.websiteUrl,
    // Edited on /brand (site import); sent back as loaded so a profile save keeps it.
    feedUrl: profile.feedUrl,
    logoImageId,
    logoUrl: null,
    consentGiven: profile.consentGiven || values.consentGiven,
    storeCities: [...values.storeCities],
    // "" clears the stored photo; the form always shows what is stored.
    heroPhotoUrl: values.heroPhotoUrl,
  };
}

/**
 * The texts of a failed save, by input: PROFILE_INVALID on the name or the website gets that
 * field's own hint (under the field, never the common «Сервіс тимчасово недоступний»); other
 * codes keep their dictionary text; an error without a field goes above the button.
 */
export function profileSaveErrors(error: unknown): {
  name?: string;
  websiteUrl?: string;
  consentGiven?: string;
  storeCities?: string;
  heroPhotoUrl?: string;
  form?: string;
} {
  const { fields, form } = toFormErrors(error, profileFields);
  const texts: ReturnType<typeof profileSaveErrors> = {};
  if (fields.name) {
    texts.name =
      fields.name === "PROFILE_INVALID"
        ? brandNameInvalidMessage
        : messages[fields.name];
  }
  if (fields.websiteUrl) {
    texts.websiteUrl =
      fields.websiteUrl === "PROFILE_INVALID"
        ? websiteUrlInvalidMessage
        : messages[fields.websiteUrl];
  }
  if (fields.consentGiven) texts.consentGiven = messages[fields.consentGiven];
  if (fields.storeCities) texts.storeCities = storeCitiesTexts.invalid;
  if (fields.heroPhotoUrl) {
    texts.heroPhotoUrl =
      fields.heroPhotoUrl === "PROFILE_INVALID"
        ? heroPhotoTexts.invalid
        : messages[fields.heroPhotoUrl];
  }
  if (form) texts.form = messages[form];
  return texts;
}
