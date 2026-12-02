package ua.fulla.catalogimport;

import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Set;

/**
 * Creates the {@link PoliteFetcher} for one brand site run (ADR-0017): the verified domain and
 * its subdomains only, {@code FULLA-bot} User-Agent, allowed content types. A bean (see
 * {@link BrandImportConfig}), so tests can give it a fake {@code HttpClient} and resolver.
 */
class SiteFetcherFactory {

    /** Media types a brand site may answer with; anything else is not read. */
    static final Set<String> CONTENT_TYPES = Set.of(
        "text/html", "application/xhtml+xml", "text/plain",
        "application/xml", "text/xml", "application/rss+xml", "application/atom+xml",
        "application/json", "application/ld+json");

    private final HttpClient client;
    private final PoliteFetcher.Resolver resolver;
    private final Duration delay;
    private final String userAgent;

    SiteFetcherFactory(HttpClient client, PoliteFetcher.Resolver resolver, Duration delay, String userAgent) {
        this.client = client;
        this.resolver = resolver;
        this.delay = delay;
        this.userAgent = userAgent;
    }

    /**
     * @param domain the verified site domain, e.g. {@code brand.ua}
     * @param host   the host of the brand's {@code websiteUrl} (the domain or a subdomain), e.g. {@code www.brand.ua}
     */
    PoliteFetcher forSite(String domain, String host, int maxRequests) {
        URI home = URI.create("https://" + host + "/");
        var policy = new PoliteFetcher.Policy(userAgent, BrandImportProperties.AGENT_TOKEN, domain, true,
            CONTENT_TYPES, resolver);
        return new PoliteFetcher(client, home, delay, maxRequests, policy);
    }

    /**
     * The brand's feed on a host that is not its site (ADR-0017, addendum 2026-12-02 (4)), only
     * for a verified site: any public https host (also after a redirect, max 3), the same caps,
     * timeout and content types; robots.txt of that host is not read (one file the brand linked).
     */
    PoliteFetcher forExternalFeed(URI feedUrl) {
        var policy = PoliteFetcher.Policy.anyPublicHost(userAgent, BrandImportProperties.AGENT_TOKEN, CONTENT_TYPES,
            resolver);
        return new PoliteFetcher(client, URI.create("https://" + feedUrl.getHost() + "/"), delay,
            EXTERNAL_FEED_REQUESTS, policy).withoutRobots();
    }

    /** Media types of a logo picture (the bytes decide what it really is). */
    static final Set<String> IMAGE_TYPES = Set.of(
        "image/png", "image/jpeg", "image/webp", "image/svg+xml", "image/x-icon", "image/vnd.microsoft.icon");

    /** Pictures opened for the site logo (SiteLogo.MAX_DOWNLOADS) and robots.txt. */
    static final int LOGO_REQUESTS = SiteLogo.MAX_DOWNLOADS + 1;

    /**
     * The site logo's pictures (ADR-0017, brand tile logo): the verified domain and its
     * subdomains, like {@link #forSite}, but image media types instead of pages.
     */
    PoliteFetcher forSiteImages(String domain, String host) {
        URI home = URI.create("https://" + host + "/");
        var policy = new PoliteFetcher.Policy(userAgent, BrandImportProperties.AGENT_TOKEN, domain, true,
            IMAGE_TYPES, resolver);
        return new PoliteFetcher(client, home, delay, LOGO_REQUESTS, policy);
    }

    /** The feed and up to three redirects. */
    static final int EXTERNAL_FEED_REQUESTS = 4;
}
