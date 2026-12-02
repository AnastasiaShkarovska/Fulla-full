package ua.fulla.catalogimport;

import java.io.IOException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.BiFunction;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import ua.fulla.products.ImportedPage;

/**
 * The walk over a sitemap's product pages for the whole-catalogue demo import (ADR-0014,
 * addendum 2026-12-01), shared by every sitemap source. One run:
 * <ol>
 *   <li>after a complete pass: first the pages that are new or changed since then (a
 *       {@code <lastmod>} newer than the end of that pass, or different from the stored one),
 *       newest first;</li>
 *   <li>then the pass goes on in URL order after the cursor (the last URL of the previous run). A
 *       page whose stored {@code <lastmod>} equals the sitemap's is not fetched: its card is
 *       only marked as still there. A known page without {@code <lastmod>} is asked with
 *       {@code If-Modified-Since}: a 304 means the same;</li>
 *   <li>the run stops when the fetcher's budget (requests or time) is used up — the cursor is
 *       kept — or when the last URL is done: the pass is complete. With the cap per source
 *       (addendum 2026-12-02), a page that could not give a card (the source is full and it is
 *       not one of its Published cards' pages) is skipped without a request, and the pass is done
 *       as soon as {@link Crawl#capReached()}.</li>
 * </ol>
 * A page that fails, or a sitemap that could not be read completely, makes the pass incomplete, so
 * it hides nothing at its end. A 403/429/challenge stops the run at once (the cursor is kept).
 */
final class SitemapCrawl {

    private static final Logger log = LoggerFactory.getLogger(SitemapCrawl.class);
    static final long PAGE_MAX_BYTES = 3L * 1024 * 1024;

    /** One {@code <url>} of a sitemap: the page and its {@code <lastmod>} (null when none). */
    record Entry(String url, String lastmod) {}

    /** A product page as read: the item plus the keys that find a duplicate page (T-15). */
    record Page(ImportedItem item, String canonicalUrl, String sku) {}

    private SitemapCrawl() {}

    /** The cursor of a sitemap pass: {@code sitemap|<last URL done>}. */
    static final String PREFIX = "sitemap|";

    static void run(PoliteFetcher fetcher, List<Entry> listing, boolean listingComplete, Crawl crawl,
            BiFunction<String, String, Optional<Page>> reader, String code) {
        Map<String, Entry> byUrl = new LinkedHashMap<>();
        for (Entry entry : listing) {
            byUrl.putIfAbsent(entry.url(), entry);
        }
        if (!listingComplete) {
            crawl.markIncomplete();
        }
        DuplicateFilter duplicates = new DuplicateFilter();
        Set<String> done = new HashSet<>();
        String cursor = crawl.cursor() != null && crawl.cursor().startsWith(PREFIX)
            ? crawl.cursor().substring(PREFIX.length()) : null;
        try {
            // 1. New and changed pages first (only once a whole pass is done: before that, the
            //    walk itself reaches every page).
            if (crawl.lastPassCompletedAt() != null) {
                List<Entry> changed = byUrl.values().stream()
                    .filter(entry -> isNewOrChanged(entry, crawl))
                    .sorted(Comparator.comparing((Entry entry) -> instant(entry.lastmod())).reversed())
                    .toList();
                for (Entry entry : changed) {
                    if (!crawl.hasRoomFor(entry.url())) {
                        continue; // the cap is reached: a new page would give no card, no request
                    }
                    if (!fetcher.hasRequestBudget()) {
                        crawl.stopAt(cursor == null ? null : PREFIX + cursor);
                        return;
                    }
                    readPage(fetcher, entry, crawl, reader, duplicates, code);
                    done.add(entry.url());
                }
            }
            // 2. The pass, in URL order after the cursor.
            List<String> urls = new ArrayList<>(byUrl.keySet());
            urls.sort(Comparator.naturalOrder());
            for (String url : urls) {
                if (crawl.capReached()) {
                    crawl.stopAt(cursor == null ? null : PREFIX + cursor); // ends the pass (the cap)
                    return;
                }
                if (cursor != null && url.compareTo(cursor) <= 0) {
                    continue;
                }
                Entry entry = byUrl.get(url);
                ImportedPage known = crawl.known(url);
                if (done.contains(url)) {
                    cursor = url;
                    continue;
                }
                if (known != null && entry.lastmod() != null && entry.lastmod().equals(known.lastmod())) {
                    crawl.unchanged(url); // the same lastmod: no request
                    cursor = url;
                    continue;
                }
                if (!crawl.hasRoomFor(url)) {
                    cursor = url; // the cap is reached: no request for a page that would give no card
                    continue;
                }
                if (!fetcher.hasRequestBudget()) {
                    crawl.stopAt(cursor == null ? null : PREFIX + cursor);
                    return;
                }
                readPage(fetcher, entry, crawl, reader, duplicates, code);
                cursor = url;
            }
            crawl.completePass();
        } catch (SourceStoppedException e) {
            log.warn("{}: the site stopped the run: {}", code, e.getMessage());
            crawl.markIncomplete();
            crawl.stopAt(cursor == null ? null : PREFIX + cursor);
        }
    }

    private static void readPage(PoliteFetcher fetcher, Entry entry, Crawl crawl,
            BiFunction<String, String, Optional<Page>> reader, DuplicateFilter duplicates, String code) {
        String url = entry.url();
        ImportedPage known = crawl.known(url);
        String ifModifiedSince = known != null && entry.lastmod() == null && known.syncedAt() != null
            ? httpDate(known.syncedAt()) : null;
        try {
            PoliteFetcher.Fetched<String> fetched = fetcher.getConditional(url, PAGE_MAX_BYTES, null, ifModifiedSince,
                body -> new String(body.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8));
            if (fetched == null) {
                return; // gone (404/410) or disallowed: its card is not seen, the pass end hides it
            }
            if (fetched.notModified()) {
                crawl.unchanged(url);
                return;
            }
            Optional<Page> page = reader.apply(fetched.body(), url);
            if (page.isPresent() && duplicates.firstTime(page.get().item().externalId(), page.get().canonicalUrl(),
                    page.get().sku())) {
                crawl.store(page.get().item(), url, entry.lastmod());
            }
        } catch (SourceStoppedException e) {
            throw e;
        } catch (IOException | RuntimeException e) {
            // One broken page doesn't stop the run, but the pass may no longer hide anything.
            log.info("{}: page {} skipped: {}", code, url, e.getMessage());
            crawl.markIncomplete();
        }
    }

    /** Not known yet and changed since the last pass, or known with another lastmod. */
    static boolean isNewOrChanged(Entry entry, Crawl crawl) {
        if (entry.lastmod() == null) {
            return false;
        }
        ImportedPage known = crawl.known(entry.url());
        if (known != null) {
            return !entry.lastmod().equals(known.lastmod());
        }
        Instant lastmod = instant(entry.lastmod());
        return lastmod.isAfter(crawl.lastPassCompletedAt());
    }

    /** A sitemap {@code <lastmod>} (W3C date or date-time) as an instant; unreadable → the epoch. */
    static Instant instant(String lastmod) {
        if (lastmod == null) {
            return Instant.EPOCH;
        }
        try {
            return OffsetDateTime.parse(lastmod).toInstant();
        } catch (DateTimeParseException e) {
            try {
                return LocalDate.parse(lastmod.length() >= 10 ? lastmod.substring(0, 10) : lastmod)
                    .atStartOfDay(ZoneOffset.UTC).toInstant();
            } catch (DateTimeParseException e2) {
                return Instant.EPOCH;
            }
        }
    }

    static String httpDate(Instant instant) {
        return DateTimeFormatter.RFC_1123_DATE_TIME.format(instant.atOffset(ZoneOffset.UTC));
    }
}
