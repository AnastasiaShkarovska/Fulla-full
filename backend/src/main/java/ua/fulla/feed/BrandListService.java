package ua.fulla.feed;

import java.text.Collator;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import ua.fulla.common.ApiException;
import ua.fulla.common.CityDirectory;
import ua.fulla.common.ErrorCode;
import ua.fulla.feed.BrandListRepository.BrandRow;

/**
 * The brands of the catalogue with their logos (ADR-0015). A logo is shown only when the brand
 * may be shown with its materials:
 * <ul>
 *   <li>a registered brand: only with consent (state CONSENTED, US-22.2) — without it null; the
 *       logo it uploaded in its profile first, else (only with {@code fulla.brands.source-logos},
 *       i.e. dev) the logo of its own site found by the brand site import (ADR-0017): the
 *       downloaded picture ({@code /api/images/…}) before the URL;</li>
 *   <li>an imported brand (ADR-0014): the source site's logo — the downloaded picture before the
 *       URL — only for a single-brand source or a marketplace, which is one brand itself (ADR-0020), and
 *       only when {@code fulla.brands.source-logos} is on — set in {@code application-dev.yml}
 *       only, so {@code prod} and {@code ops} always get null.</li>
 * </ul>
 * Owners whose names give the same {@link BrandKey} are one brand: counts are added up, the
 * name of the owner with the most cards wins, a registered brand's logo before a source logo.
 */
@Service
class BrandListService {

    static final String LIGHT = "light";

    private static final Comparator<Object> UKRAINIAN = Collator.getInstance(Locale.forLanguageTag("uk"));

    private final BrandListRepository repository;
    private final BrandClickRepository clicks;
    private final boolean sourceLogos;

    BrandListService(BrandListRepository repository, BrandClickRepository clicks,
            @Value("${fulla.brands.source-logos:false}") boolean sourceLogos) {
        this.repository = repository;
        this.clicks = clicks;
        this.sourceLogos = sourceLogos;
    }

    /**
     * Counts one click on a brand of the catalogue (tile or «Перейти на сайт бренду»). Only
     * brands that {@link #brands()} lists are counted, so no other key reaches the table;
     * an unknown key → 404 NOT_FOUND. Repeated clicks are dropped by the browser (one per brand
     * and day per tab session); the controller limits the requests per IP address.
     */
    void click(String brandKey) {
        String key = BrandKey.of(brandKey);
        boolean listed = repository.listWithPublishedCards().stream()
            .anyMatch(row -> BrandKey.of(row.name()).equals(key));
        if (!listed) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Unknown brand");
        }
        clicks.record(key);
    }

    List<BrandSummary> brands() {
        Map<String, Integer> clicksByKey = clicks.clicksInWindow();
        Map<String, List<BrandRow>> byKey = new LinkedHashMap<>();
        for (BrandRow row : repository.listWithPublishedCards()) {
            byKey.computeIfAbsent(BrandKey.of(row.name()), key -> new ArrayList<>()).add(row);
        }
        List<BrandSummary> brands = new ArrayList<>();
        byKey.forEach((key, rows) -> brands.add(merge(key, rows, clicksByKey.getOrDefault(key, 0))));
        brands.sort(Comparator.comparing(BrandSummary::name, UKRAINIAN));
        return brands;
    }

    private BrandSummary merge(String key, List<BrandRow> rows, int clicks30d) {
        BrandRow main = rows.stream().max(Comparator.comparingInt(BrandRow::productCount)).orElseThrow();
        int count = rows.stream().mapToInt(BrandRow::productCount).sum();
        // The owner whose logo is shown: a registered brand before a source.
        BrandRow logoOwner = rows.stream().filter(row -> !row.imported() && logoUrl(row) != null).findFirst()
            .orElseGet(() -> rows.stream().filter(row -> logoUrl(row) != null).findFirst().orElse(null));
        String logo = logoOwner == null ? null : logoUrl(logoOwner);
        List<String> cities = CityDirectory.sorted(rows.stream()
            .flatMap(row -> FeedRepository.storeCities(row.storeCities()).stream()).toList());
        // A brand of several owners appeared with the first of them.
        java.time.Instant firstSeenAt = rows.stream().map(BrandRow::firstSeenAt)
            .min(Comparator.naturalOrder()).orElseThrow();
        // The hero slide (ADR-0032): a registered brand's own choice, shown (like its logo) only
        // with consent; a mode without its photos is AUTO.
        HeroChoice hero = rows.stream().filter(row -> !row.imported() && row.consented())
            .map(BrandListService::heroChoice).filter(choice -> !choice.photos().isEmpty())
            .findFirst().orElse(HeroChoice.AUTO);
        return new BrandSummary(key, main.name().strip(), logo, count, cities, logoBackground(logoOwner),
            clicks30d, firstSeenAt, hero.photos().isEmpty() ? null : hero.photos().get(0), hero.mode(), hero.photos());
    }

    /** A brand's hero mode with its photos in order (ADR-0032). */
    record HeroChoice(String mode, List<String> photos) {
        static final HeroChoice AUTO = new HeroChoice("AUTO", List.of());
    }

    /** WIDE with its photo, PAIR with both; anything else (AUTO, a photo missing) → AUTO. */
    static HeroChoice heroChoice(BrandRow row) {
        if ("WIDE".equals(row.heroMode()) && row.heroPhotoUrl() != null) {
            return new HeroChoice("WIDE", List.of(row.heroPhotoUrl()));
        }
        if ("PAIR".equals(row.heroMode()) && row.heroPhotoUrl() != null && row.heroPhotoUrl2() != null) {
            return new HeroChoice("PAIR", List.of(row.heroPhotoUrl(), row.heroPhotoUrl2()));
        }
        return HeroChoice.AUTO;
    }

    /**
     * The background of the shown logo: the one the import found for a site logo (a downloaded
     * picture's from its pixels, an SVG's from its colours); else for a source logo URL the
     * configured one ({@code "dark"} or {@code "#rrggbb"}); {@code "light"} for registered brands'
     * own logos and without a logo.
     */
    String logoBackground(BrandRow logoOwner) {
        if (logoOwner == null) {
            return LIGHT;
        }
        if (showsSiteLogo(logoOwner) && logoOwner.fetchedLogoBackground() != null) {
            return logoOwner.fetchedLogoBackground();
        }
        return logoOwner.imported() && logoOwner.sourceLogoBackground() != null
            ? logoOwner.sourceLogoBackground() : LIGHT;
    }

    /** The shown logo is the one the import found on the site (a stored picture or an SVG URL). */
    private boolean showsSiteLogo(BrandRow row) {
        String shown = logoUrl(row);
        if (shown == null) {
            return false;
        }
        if (row.fetchedLogoImageId() != null) {
            return shown.equals(fetchedLogoUrl(row));
        }
        return shown.equals(row.imported() ? row.sourceLogoUrl() : row.siteLogoUrl());
    }

    private static String fetchedLogoUrl(BrandRow row) {
        return "/api/images/" + row.fetchedLogoImageId();
    }

    /** The logo this owner may show, as {@code logoDisplayUrl} of the profile does it; or null. */
    String logoUrl(BrandRow row) {
        if (row.imported()) {
            if (!sourceLogos || !row.ownsSourceLogo()) {
                return null;
            }
            return row.fetchedLogoImageId() != null ? fetchedLogoUrl(row) : row.sourceLogoUrl();
        }
        if (!row.consented()) {
            return null;
        }
        if (row.logoImageId() != null) {
            return "/api/images/" + row.logoImageId();
        }
        if (row.logoUrl() != null) {
            return row.logoUrl();
        }
        if (!sourceLogos) {
            return null;
        }
        return row.fetchedLogoImageId() != null ? fetchedLogoUrl(row) : row.siteLogoUrl();
    }
}
