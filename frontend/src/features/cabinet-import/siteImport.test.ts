import { describe, expect, it } from "vitest";
import type { BrandProfileResponse, ImportStatus } from "../../api/types";
import { pollInterval, POLL_MS } from "./api";
import {
  formatDateTime,
  importStep,
  feedUrlProblem,
  isFeedUrlOnSite,
  isSiteVerified,
  verificationFileText,
  verificationMetaTag,
  verificationRequired,
  waitUntil,
  websiteDomain,
} from "./siteImport";

const profile = {
  websiteUrl: "https://www.goldi.ua/uk",
  siteDomain: null,
} as BrandProfileResponse;

const idleStatus: ImportStatus = {
  status: "IDLE",
  method: null,
  startedAt: null,
  finishedAt: null,
  lastSuccessAt: null,
  lastSyncedAt: null,
  nextAllowedAt: null,
  found: 0,
  created: 0,
  updated: 0,
  skipped: 0,
  hidden: 0,
  total: 0,
  imported: 0,
  skippedBy: { notClothing: 0, soldOut: 0, notUah: 0, noPhoto: 0, other: 0 },
  errorCode: null,
  verificationRequired: true,
  demoMode: false,
  feedNotModified: false,
  feedUnchangedSince: null,
};

describe("importStep", () => {
  it("asks for a website, then the verification, then offers the import", () => {
    expect(importStep({ ...profile, websiteUrl: null }, true)).toBe(
      "no-website",
    );
    expect(importStep(profile, true)).toBe("verify");
    expect(importStep({ ...profile, siteDomain: "goldi.ua" }, true)).toBe(
      "ready",
    );
  });

  it("in demo mode skips the verification: a website is enough", () => {
    expect(importStep(profile, false)).toBe("ready");
    expect(importStep({ ...profile, websiteUrl: null }, false)).toBe(
      "no-website",
    );
  });

  it("waits for the status before choosing", () => {
    expect(importStep(profile, null)).toBe("loading");
  });
});

describe("verificationRequired", () => {
  it("comes only from the status, and is required when unknown", () => {
    expect(verificationRequired(idleStatus, false)).toBe(true);
    expect(
      verificationRequired(
        { ...idleStatus, verificationRequired: false, demoMode: true },
        false,
      ),
    ).toBe(false);
    expect(verificationRequired(undefined, true)).toBeNull();
    // a failed load or an older backend without the field: the safe side
    expect(verificationRequired(undefined, false)).toBe(true);
    const old = { ...idleStatus } as Partial<ImportStatus>;
    delete old.verificationRequired;
    expect(verificationRequired(old as ImportStatus, false)).toBe(true);
  });
});

describe("websiteDomain", () => {
  it("is the host without www., like the server's SiteDomain", () => {
    expect(websiteDomain("https://www.goldi.ua/uk?x=1")).toBe("goldi.ua");
    expect(websiteDomain("https://shop.goldi.ua")).toBe("shop.goldi.ua");
    expect(websiteDomain("not a url")).toBeNull();
    expect(websiteDomain(null)).toBeNull();
  });
});

describe("verification snippets", () => {
  it("are the exact tag and file the server checks", () => {
    expect(verificationMetaTag("abc123")).toBe(
      '<meta name="fulla-verification" content="abc123">',
    );
    expect(verificationFileText("abc123")).toBe("abc123\n");
  });
});

describe("isFeedUrlOnSite", () => {
  it("accepts empty and https links on the domain or a subdomain only", () => {
    expect(isFeedUrlOnSite("", "goldi.ua")).toBe(true);
    expect(isFeedUrlOnSite("https://goldi.ua/feed.xml", "goldi.ua")).toBe(true);
    expect(isFeedUrlOnSite("https://export.goldi.ua/g.xml", "goldi.ua")).toBe(
      true,
    );
    expect(isFeedUrlOnSite("http://goldi.ua/feed.xml", "goldi.ua")).toBe(false);
    expect(isFeedUrlOnSite("https://notgoldi.ua/feed.xml", "goldi.ua")).toBe(
      false,
    );
    expect(isFeedUrlOnSite("https://prom.ua/feed.xml", "goldi.ua")).toBe(false);
  });
});

describe("polling", () => {
  it("polls every 3 s only while the import runs", () => {
    expect(POLL_MS).toBe(3000);
    expect(pollInterval({ ...idleStatus, status: "RUNNING" })).toBe(3000);
    expect(pollInterval({ ...idleStatus, status: "DONE" })).toBe(false);
    expect(pollInterval(undefined)).toBe(false);
  });
});

describe("waitUntil", () => {
  const next = "2026-11-25T16:30:00Z";
  const before = Date.parse("2026-11-25T16:25:00Z");
  const after = Date.parse("2026-11-25T16:31:00Z");

  it("is the next allowed time while it is ahead and nothing runs", () => {
    const done = {
      ...idleStatus,
      status: "DONE",
      nextAllowedAt: next,
    } as const;
    expect(waitUntil(done, before)).toBe(next);
    expect(waitUntil(done, after)).toBeNull();
    expect(waitUntil({ ...done, status: "RUNNING" }, before)).toBeNull();
  });
});

describe("formatDateTime", () => {
  it("shows Kyiv time", () => {
    expect(formatDateTime("2026-11-25T16:20:00Z")).toBe("25.11.2026, 18:20");
  });
});

describe("feedUrlProblem (ADR-0017, addendum 2026-12-02 (4))", () => {
  const prom =
    "https://my.prom.ua/cabinet/export_products/xml/1234567?hash_tag=0f1e&languages=uk";

  it("before the site is verified: only the website's domain", () => {
    expect(feedUrlProblem("", "goldi.ua", false)).toBeNull();
    expect(
      feedUrlProblem("https://goldi.ua/feed.xml", "goldi.ua", false),
    ).toBeNull();
    expect(feedUrlProblem(prom, "goldi.ua", false)).toBe("needs-verified-site");
  });

  it("after the verification: any https host, e.g. a Prom export", () => {
    expect(feedUrlProblem(prom, "goldi.ua", true)).toBeNull();
    expect(
      feedUrlProblem(
        "https://cdn.horoshop.ua/export/goldi.xml",
        "goldi.ua",
        true,
      ),
    ).toBeNull();
  });

  it("https only, verified or not", () => {
    for (const verified of [false, true]) {
      expect(
        feedUrlProblem(prom.replace("https", "http"), "goldi.ua", verified),
      ).toBe("not-https");
      expect(feedUrlProblem("prom.ua/feed.xml", "goldi.ua", verified)).toBe(
        "not-https",
      );
    }
  });
});

describe("isSiteVerified", () => {
  const base = {
    websiteUrl: "https://www.goldi.ua",
    siteDomain: "goldi.ua",
    siteVerifiedAt: "2026-11-24T10:00:00Z",
  };
  it("verified, and the website still on that domain", () => {
    expect(isSiteVerified(base as never)).toBe(true);
    expect(isSiteVerified({ ...base, siteVerifiedAt: null } as never)).toBe(
      false,
    );
    expect(
      isSiteVerified({ ...base, websiteUrl: "https://other.ua" } as never),
    ).toBe(false);
  });
});
