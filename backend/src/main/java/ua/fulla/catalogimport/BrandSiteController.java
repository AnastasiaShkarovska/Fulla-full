package ua.fulla.catalogimport;

import java.time.Instant;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.SessionAccount;

/** Brand site verification and import (ADR-0017, api.md §2.1); ROLE_BRAND is required by SecurityConfig. */
@RestController
class BrandSiteController {

    record VerifyResponse(String siteDomain, Instant siteVerifiedAt, SiteVerifier.Method method) {}

    /** {@code status}: IDLE | RUNNING | DONE | FAILED; {@code method}: FEED | YML | SHOPIFY | SITEMAP | null. */
    record ImportStatusResponse(
            String status,
            String method,
            Instant startedAt,
            Instant finishedAt,
            Instant lastSuccessAt,
            /** When the last successful sync finished («Оновлено: …»); the same as lastSuccessAt. */
            Instant lastSyncedAt,
            Instant nextAllowedAt,
            int found,
            int created,
            int updated,
            int skipped,
            int hidden,
            /** Products the listing (the feed) names in all (2026-12-02). */
            int total,
            /** Of them, in FULLA now: new, changed or unchanged cards. */
            int imported,
            /** Why the rest were not imported. */
            SkippedBy skippedBy,
            String errorCode,
            /** False only in demo mode (profile dev): the client then shows no verification step. */
            boolean verificationRequired,
            /** {@code !verificationRequired}. */
            boolean demoMode,
            /**
             * The last run asked the feed with If-None-Match / If-Modified-Since and got 304:
             * nothing was read or re-imported (ADR-0017, addendum 2026-12-02 (4)).
             */
            boolean feedNotModified,
            /** With {@code feedNotModified}: when the feed was last downloaded and imported; else null. */
            Instant feedUnchangedSince) {}

    /** The reasons of {@code total − imported} (ADR-0017, addendum 2026-12-02). */
    record SkippedBy(int notClothing, int soldOut, int notUah, int noPhoto, int other) {}

    private final BrandSiteService sites;
    private final BrandImportService imports;
    private final BrandImportProperties properties;

    BrandSiteController(BrandSiteService sites, BrandImportService imports, BrandImportProperties properties) {
        this.sites = sites;
        this.imports = imports;
        this.properties = properties;
    }

    @PostMapping("/api/brand/site/verify")
    VerifyResponse verify(@AuthenticationPrincipal SessionAccount brand) {
        var verified = sites.verify(brand.accountId(), brand.email());
        return new VerifyResponse(verified.siteDomain(), verified.siteVerifiedAt(), verified.method());
    }

    /** Starts the import in the background: 202 with the state, now RUNNING. */
    @PostMapping("/api/brand/import")
    @ResponseStatus(HttpStatus.ACCEPTED)
    ImportStatusResponse startImport(@AuthenticationPrincipal SessionAccount brand) {
        return response(imports.requestImport(brand.accountId()));
    }

    @GetMapping("/api/brand/import/status")
    ImportStatusResponse status(@AuthenticationPrincipal SessionAccount brand) {
        return response(imports.status(brand.accountId()));
    }

    private ImportStatusResponse response(BrandImportState state) {
        Instant next = state.startedAt() == null ? null : state.startedAt().plus(properties.importInterval());
        return new ImportStatusResponse(
            state.status().toUpperCase(Locale.ROOT),
            state.method() == null ? null : state.method().toUpperCase(Locale.ROOT),
            state.startedAt(),
            state.finishedAt(),
            state.lastSuccessAt(),
            state.lastSuccessAt(),
            next,
            state.found(),
            state.created(),
            state.updated(),
            state.skipped(),
            state.hidden(),
            state.counts().total(),
            state.counts().imported(),
            new SkippedBy(state.counts().skips().notClothing(), state.counts().skips().soldOut(),
                state.counts().skips().notUah(), state.counts().skips().noPhoto(), state.counts().skips().other()),
            state.errorCode(),
            imports.verificationRequired(),
            !imports.verificationRequired(),
            state.feed().notModified(),
            state.feed().notModified() ? state.feed().fetchedAt() : null);
    }
}
