import type { BrandProfileResponse, ImportStatus } from "../../api/types";
import { siteImportTexts as t } from "../../shared/messages";
import { APP_LOCALE } from "../../shared/locale";

/** Which step of «Імпорт з сайту» the brand is on (ADR-0017). */
export type ImportStep = "no-website" | "loading" | "verify" | "ready";

/**
 * Whether the server requires the ownership check, from the import status only: `null` while
 * the status is not loaded yet. A status without the field (an older backend) or a failed load
 * counts as «required» — the safe side; the server decides anyway.
 */
export function verificationRequired(
  status: ImportStatus | null | undefined,
  loading: boolean,
): boolean | null {
  if (status) return status.verificationRequired !== false;
  return loading ? null : true;
}

/**
 * The step to show. In demo mode (`required === false`) there is no verification step: a
 * website in the profile is enough.
 */
export function importStep(
  profile: BrandProfileResponse,
  required: boolean | null,
): ImportStep {
  // Truthiness, not `=== null`: a raw answer of an older backend leaves the keys out.
  if (!profile.websiteUrl) return "no-website";
  if (required === null) return "loading";
  if (!required) return "ready";
  return profile.siteDomain ? "ready" : "verify";
}

/**
 * The domain the brand verifies: the website's host without «www.», like the server's
 * SiteDomain (the server is the authority; this is only for the texts).
 */
export function websiteDomain(websiteUrl: string | null): string | null {
  if (!websiteUrl) return null;
  try {
    const host = new URL(websiteUrl).hostname.toLowerCase().replace(/\.$/, "");
    return host.startsWith("www.") && host.indexOf(".", 4) > 0
      ? host.slice(4)
      : host;
  } catch {
    return null;
  }
}

/** The exact tag the server looks for on the home page. */
export function verificationMetaTag(token: string): string {
  return `<meta name="fulla-verification" content="${token}">`;
}

export const VERIFICATION_FILE_NAME = "fulla-verification.txt";

/** The file's content: only the token (a final newline is ignored by the server). */
export function verificationFileText(token: string): string {
  return `${token}\n`;
}

export function isRunning(status: ImportStatus | null | undefined): boolean {
  return status?.status === "RUNNING";
}

/**
 * The feed must be an https:// link on the website's domain or a subdomain (api.md, PUT
 * profile `feedUrl`); empty means no feed.
 */
export function isFeedUrlOnSite(value: string, domain: string): boolean {
  const host = feedHost(value);
  if (host === "") return true;
  return host !== null && (host === domain || host.endsWith(`.${domain}`));
}

/**
 * The host of an https:// feed link: "" for an empty field, null when it is not an https URL.
 */
function feedHost(value: string): string | null {
  const url = value.trim();
  if (url === "") return "";
  if (!url.startsWith("https://")) return null;
  try {
    return new URL(url).hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}

/** What is wrong with a feed link, if anything (ADR-0017, addendum 2026-12-02 (4)). */
export type FeedUrlProblem = "not-https" | "needs-verified-site" | null;

/**
 * Once the site is verified the feed may be on any host (a Prom export, a platform's CDN);
 * before that only on the website's domain. The server is the authority (api.md, PUT profile).
 */
export function feedUrlProblem(
  value: string,
  domain: string,
  siteVerified: boolean,
): FeedUrlProblem {
  const host = feedHost(value);
  if (host === null) return "not-https";
  if (host === "" || siteVerified || isFeedUrlOnSite(value, domain)) {
    return null;
  }
  return "needs-verified-site";
}

/** The profile's site is verified and the website is still on that domain. */
export function isSiteVerified(profile: BrandProfileResponse): boolean {
  return (
    Boolean(profile.siteVerifiedAt) &&
    Boolean(profile.siteDomain) &&
    profile.siteDomain === websiteDomain(profile.websiteUrl)
  );
}

const dateTime = new Intl.DateTimeFormat(APP_LOCALE, {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Kyiv",
});

const time = new Intl.DateTimeFormat(APP_LOCALE, {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Kyiv",
});

/** «25.11.2026, 18:20» in Kyiv time. */
export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

/** «18:30» in Kyiv time. */
export function formatTime(iso: string): string {
  return time.format(new Date(iso));
}

/** The next import may start only after `nextAllowedAt` (one import per 10 minutes). */
export function waitUntil(
  status: ImportStatus | null | undefined,
  now: number,
): string | null {
  const next = status?.nextAllowedAt;
  if (!next || isRunning(status)) return null;
  return new Date(next).getTime() > now ? next : null;
}

const kyivDay = new Intl.DateTimeFormat(APP_LOCALE, {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Europe/Kyiv",
});

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * «сьогодні о 14:32», «вчора о 09:05» or «20.11.2026 о 14:32», in Kyiv time; `now` is the
 * moment to compare with (ms).
 */
export function formatSyncedAt(iso: string, now: number): string {
  const day = kyivDay.format(new Date(iso));
  const at = formatTime(iso);
  if (day === kyivDay.format(new Date(now))) return t.today(at);
  if (day === kyivDay.format(new Date(now - DAY_MS))) return t.yesterday(at);
  return t.onDate(day, at);
}

/** When the last successful sync finished; an older backend only sends lastSuccessAt. */
export function lastSyncedAt(
  status: ImportStatus | null | undefined,
): string | null {
  return status?.lastSyncedAt ?? status?.lastSuccessAt ?? null;
}
