package ua.fulla.catalogimport;

import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;
import java.util.zip.GZIPInputStream;

/**
 * The only way the server touches a brand's or a source's site (ADR-0014, ADR-0017). One
 * instance per source/brand and run: honest User-Agent, robots.txt respected, a hard cap on
 * requests (and, for a demo run, on its time), body size caps, a stop on 403/429/bot challenge,
 * gzip accepted, conditional requests where the caller has validators. No retries.
 *
 * <p>Per host, across every fetcher of the app (the demo import and the brand import alike): one
 * request at a time (the next one waits until the previous body is read) and at least
 * {@code delay} from the end of one request to the start of the next.
 *
 * <p>SSRF guards, checked for the first URL <b>and again for every redirect</b> (max 3), before
 * anything is sent: {@code https} only, port 443, no user info, the host must be the allowed
 * domain (or a subdomain, when the {@link Policy} allows it), and every address the host
 * resolves to must be public ({@link AddressGuard}). The JDK caches a positive DNS answer for
 * 30 s, so the {@code HttpClient}'s own lookup right after ours gets the same addresses.
 * Optionally only listed {@code Content-Type}s are read.
 */
class PoliteFetcher {

    static final String USER_AGENT = "FULLA-demo-importer/0.1";
    static final String AGENT_TOKEN = "FULLA-demo-importer";

    /** Resolves a host name; {@code InetAddress::getAllByName} outside tests. */
    @FunctionalInterface
    interface Resolver {
        InetAddress[] resolve(String host) throws UnknownHostException;
    }

    /**
     * Who we say we are and where we may go.
     *
     * @param domain       the allowed host (e.g. {@code brand.ua})
     * @param subdomains   also allow {@code www.brand.ua}, {@code shop.brand.ua}, …
     * @param contentTypes allowed media types of a 2xx body (lower case, no parameters); null = any
     */
    record Policy(String userAgent, String agentToken, String domain, boolean subdomains, Set<String> contentTypes,
            Resolver resolver) {

        /** ADR-0014 demo sources: exactly the source host, any content type. */
        static Policy demo(URI baseUrl) {
            return new Policy(USER_AGENT, AGENT_TOKEN, baseUrl.getHost(), false, null, InetAddress::getAllByName);
        }

        /**
         * A brand's feed on another host (ADR-0017, addendum 2026-12-02 (4)), e.g. a Prom export:
         * any host, also after a redirect (a platform's CDN); every hop still has to be https on
         * port 443 with only public addresses behind it.
         */
        static Policy anyPublicHost(String userAgent, String agentToken, Set<String> contentTypes, Resolver resolver) {
            return new Policy(userAgent, agentToken, null, false, contentTypes, resolver);
        }

        /** {@code domain == null}: any host (the address checks still apply). */
        boolean allowsHost(String host) {
            if (domain == null) {
                return true;
            }
            String h = host.toLowerCase(Locale.ROOT);
            String d = domain.toLowerCase(Locale.ROOT);
            return h.equals(d) || (subdomains && h.endsWith("." + d));
        }
    }
    static final Duration TIMEOUT = Duration.ofSeconds(15);
    static final long ROBOTS_MAX_BYTES = 512 * 1024;
    private static final int MAX_REDIRECTS = 3;
    private static final Set<Integer> REDIRECTS = Set.of(301, 302, 303, 307, 308);

    /** Reads the body of a successful response; the stream is closed by the fetcher. */
    @FunctionalInterface
    interface BodyReader<T> {
        T read(InputStream body) throws IOException;
    }

    private final HttpClient client;
    private final URI baseUrl;
    private final Duration delay;
    private final int maxRequests;
    private final Policy policy;
    private RobotsRules robots;
    private int requests;
    private int robotsBlocked;
    /** {@link System#nanoTime} after which no request is sent; 0 = no time budget. */
    private long deadlineNanos;

    /** One request at a time per host, and when the last one there ended. Shared by all fetchers. */
    private static final class HostGate {
        final ReentrantLock lock = new ReentrantLock(true);
        long lastEndNanos;
    }

    private static final Map<String, HostGate> GATES = new ConcurrentHashMap<>();

    /**
     * A conditional or plain GET: the body as read, or {@code notModified} (304) with no body; the
     * response's validators for the next conditional request.
     */
    record Fetched<T>(T body, boolean notModified, String etag, String lastModified) {}

    /** A demo source of ADR-0014. */
    PoliteFetcher(HttpClient client, URI baseUrl, Duration delay, int maxRequests) {
        this(client, baseUrl, delay, maxRequests, Policy.demo(baseUrl));
    }

    PoliteFetcher(HttpClient client, URI baseUrl, Duration delay, int maxRequests, Policy policy) {
        this.client = client;
        this.baseUrl = baseUrl;
        this.delay = delay;
        this.maxRequests = maxRequests;
        this.policy = policy;
    }

    /**
     * First request of every run. 404 → everything allowed; any other non-2xx, a timeout or a
     * network error → {@link SourceStoppedException} (the source is skipped this run).
     */
    void loadRobots() {
        try {
            String text = get(baseUrl.resolve("/robots.txt"), ROBOTS_MAX_BYTES, false,
                body -> new String(body.readAllBytes(), StandardCharsets.UTF_8));
            robots = text == null ? RobotsRules.allowAll() : RobotsRules.parse(text, policy.agentToken());
        } catch (IOException e) {
            throw new SourceStoppedException("robots.txt can't be read: " + e.getMessage(), e);
        }
    }

    /** The run may last at most {@code budget} from now (ADR-0014 demo runs); returns this. */
    /**
     * Instead of {@link #loadRobots()}, for one file the brand itself linked on a host that is not
     * its site (ADR-0017, addendum 2026-12-02 (4)): e.g. my.prom.ua forbids every bot in its
     * robots.txt, yet the export link is the brand's own file, not a crawl of that host. The
     * address checks, caps, pauses and timeouts stay.
     */
    PoliteFetcher withoutRobots() {
        robots = RobotsRules.allowAll();
        return this;
    }

    PoliteFetcher withTimeBudget(Duration budget) {
        deadlineNanos = System.nanoTime() + Math.max(1, budget.toNanos());
        return this;
    }

    /** When true, the run has read enough (the demo import's cap, ADR-0014 addendum 2026-12-02). */
    private java.util.function.BooleanSupplier stop;

    /**
     * From now on {@link #hasRequestBudget} is false as soon as {@code stop} says so; every importer
     * checks it before its next request, so this is the one place that stops all of them.
     * {@code null} removes the condition (the stock check after the crawl). Returns this.
     */
    PoliteFetcher stopWhen(java.util.function.BooleanSupplier stop) {
        this.stop = stop;
        return this;
    }

    /** Requests left and time left (and the run has not read enough yet). */
    boolean hasRequestBudget() {
        return requests < maxRequests && !outOfTime() && (stop == null || !stop.getAsBoolean());
    }

    private boolean outOfTime() {
        return deadlineNanos != 0 && System.nanoTime() - deadlineNanos >= 0;
    }

    int requestsMade() {
        return requests;
    }

    /** How many URLs robots.txt did not let us read in this run. */
    int robotsBlocked() {
        return robotsBlocked;
    }

    URI baseUrl() {
        return baseUrl;
    }

    /** UTF-8 text of the page, or null when robots.txt disallows it or it is gone (404/410). */
    String getText(String url, long maxBytes) throws IOException {
        return getStream(url, maxBytes, body -> new String(body.readAllBytes(), StandardCharsets.UTF_8));
    }

    /** Like {@link #getText}, but streams the body (the reader may stop early, e.g. after 50 items). */
    <T> T getStream(String url, long maxBytes, BodyReader<T> reader) throws IOException {
        if (robots == null) {
            throw new IllegalStateException("loadRobots() first");
        }
        Fetched<T> fetched = getConditional(url, maxBytes, null, null, reader);
        return fetched == null ? null : fetched.body();
    }

    /**
     * A GET with {@code If-None-Match: etag} and/or {@code If-Modified-Since: lastModified} (an
     * HTTP date) when given. Null when robots.txt disallows the URL or it is gone (404/410);
     * {@code notModified} when the site answered 304.
     */
    <T> Fetched<T> getConditional(String url, long maxBytes, String etag, String lastModified, BodyReader<T> reader)
            throws IOException {
        if (robots == null) {
            throw new IllegalStateException("loadRobots() first");
        }
        URI uri = checkedUri(url);
        if (!robots.isAllowed(pathAndQuery(uri))) {
            robotsBlocked++;
            return null; // skipped, never retried another way
        }
        return get(uri, maxBytes, true, etag, lastModified, reader);
    }

    private <T> T get(URI start, long maxBytes, boolean checkRobots, BodyReader<T> reader) throws IOException {
        Fetched<T> fetched = get(start, maxBytes, checkRobots, null, null, reader);
        return fetched == null ? null : fetched.body();
    }

    private <T> Fetched<T> get(URI start, long maxBytes, boolean checkRobots, String etag, String lastModified,
            BodyReader<T> reader) throws IOException {
        URI uri = checkedUri(start.toString());
        for (int hop = 0; ; hop++) {
            HostGate gate = GATES.computeIfAbsent(uri.getHost().toLowerCase(Locale.ROOT), host -> new HostGate());
            gate.lock.lock();
            try {
                Fetched<T> result = exchange(gate, uri, start, hop, maxBytes, checkRobots, etag, lastModified, reader);
                if (result != REDIRECT) {
                    return result;
                }
            } finally {
                gate.lastEndNanos = System.nanoTime();
                gate.lock.unlock();
            }
            uri = nextHop;
        }
    }

    /** Marker of {@link #exchange}: follow {@link #nextHop}. */
    @SuppressWarnings("rawtypes")
    private static final Fetched REDIRECT = new Fetched<>(null, false, null, null);
    private URI nextHop;

    /** One request and its body, while holding the host's gate. */
    @SuppressWarnings("unchecked")
    private <T> Fetched<T> exchange(HostGate gate, URI uri, URI start, int hop, long maxBytes, boolean checkRobots,
            String etag, String lastModified, BodyReader<T> reader) throws IOException {
        {
            waitForTurn(gate);
            HttpResponse<InputStream> response = send(uri, etag, lastModified);
            int status = response.statusCode();
            if (response.headers().firstValue("cf-mitigated").isPresent()) {
                close(response);
                throw new SourceStoppedException("Bot challenge on " + uri);
            }
            if (status == 403 || status == 429) {
                close(response);
                throw new SourceStoppedException("HTTP " + status + " on " + uri);
            }
            if (REDIRECTS.contains(status)) {
                close(response);
                if (hop >= MAX_REDIRECTS) {
                    throw new IOException("Too many redirects from " + start);
                }
                String location = response.headers().firstValue("location")
                    .orElseThrow(() -> new IOException("Redirect without Location from " + response.uri()));
                // The same SSRF checks (scheme, port, domain, public address) for every hop.
                URI next = checkedUri(response.uri().resolve(location).toString());
                if (checkRobots && !robots.isAllowed(pathAndQuery(next))) {
                    robotsBlocked++;
                    return null;
                }
                nextHop = next;
                return REDIRECT;
            }
            if (status == 404 || status == 410) {
                close(response);
                return null;
            }
            if (status == 304 && (etag != null || lastModified != null)) {
                close(response);
                return new Fetched<>(null, true, etag, lastModified);
            }
            if (status < 200 || status > 299) {
                close(response);
                throw new IOException("HTTP " + status + " on " + uri);
            }
            if (policy.contentTypes() != null) {
                String type = mediaType(response.headers().firstValue("content-type").orElse(""));
                if (!policy.contentTypes().contains(type)) {
                    close(response);
                    throw new ContentTypeException("Content-Type '" + type + "' is not allowed on " + uri);
                }
            }
            String newEtag = response.headers().firstValue("etag").orElse(null);
            String newLastModified = response.headers().firstValue("last-modified").orElse(null);
            InputStream raw = response.body();
            if ("gzip".equalsIgnoreCase(response.headers().firstValue("content-encoding").orElse("").strip())) {
                raw = new GZIPInputStream(raw);
            }
            // The cap counts the bytes after decompression: a small gzip can't hide a huge body.
            try (InputStream body = new CappedInputStream(raw, maxBytes)) {
                return new Fetched<>(reader.read(body), false, newEtag, newLastModified);
            }
        }
    }

    private HttpResponse<InputStream> send(URI uri, String etag, String lastModified) throws IOException {
        if (requests >= maxRequests) {
            throw new IOException("Request cap of " + maxRequests + " reached");
        }
        if (outOfTime()) {
            throw new IOException("Time budget of the run reached");
        }
        requests++;
        HttpRequest.Builder request = HttpRequest.newBuilder(uri)
            .timeout(TIMEOUT)
            .header("User-Agent", policy.userAgent())
            .header("Accept-Encoding", "gzip")
            .GET();
        if (etag != null) {
            request.header("If-None-Match", etag);
        }
        if (lastModified != null) {
            request.header("If-Modified-Since", lastModified);
        }
        try {
            return client.send(request.build(), HttpResponse.BodyHandlers.ofInputStream());
        } catch (HttpTimeoutException e) {
            throw new IOException("Timeout on " + uri, e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("Interrupted", e);
        }
    }

    /** At least {@code delay} since the last request to this host (by any fetcher) ended. */
    private void waitForTurn(HostGate gate) throws IOException {
        if (gate.lastEndNanos == 0) {
            return;
        }
        long waitNanos = delay.toNanos() - (System.nanoTime() - gate.lastEndNanos);
        if (waitNanos > 0) {
            try {
                Thread.sleep(Duration.ofNanos(waitNanos));
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IOException("Interrupted", e);
            }
        }
    }

    /**
     * SSRF guard: {@code https}, port 443 (or none), no user info, an allowed host, and only
     * public addresses behind it. Nothing is sent for a refused URL.
     */
    private URI checkedUri(String url) throws IOException {
        URI uri = ImportText.parse(url);
        if (uri == null || !"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null
                || !policy.allowsHost(uri.getHost())) {
            throw new UnsafeUrlException("Not an https URL of " + policy.domain() + ": " + url);
        }
        if (uri.getPort() != -1 && uri.getPort() != 443) {
            throw new UnsafeUrlException("Only port 443 is allowed: " + url);
        }
        if (uri.getRawUserInfo() != null) {
            throw new UnsafeUrlException("User info is not allowed in " + url);
        }
        InetAddress[] addresses;
        try {
            addresses = policy.resolver().resolve(uri.getHost());
        } catch (UnknownHostException e) {
            throw new IOException("Unknown host " + uri.getHost(), e);
        }
        if (addresses == null || addresses.length == 0) {
            throw new IOException("Unknown host " + uri.getHost());
        }
        for (InetAddress address : addresses) {
            if (!AddressGuard.isPublic(address)) {
                throw new UnsafeUrlException(uri.getHost() + " resolves to a non-public address");
            }
        }
        return uri;
    }

    /** {@code "text/html; charset=utf-8"} → {@code text/html}. */
    private static String mediaType(String contentType) {
        int semicolon = contentType.indexOf(';');
        String type = semicolon < 0 ? contentType : contentType.substring(0, semicolon);
        return type.strip().toLowerCase(Locale.ROOT);
    }

    private static String pathAndQuery(URI uri) {
        String path = uri.getRawPath() == null || uri.getRawPath().isEmpty() ? "/" : uri.getRawPath();
        return uri.getRawQuery() == null ? path : path + "?" + uri.getRawQuery();
    }

    private static void close(HttpResponse<InputStream> response) {
        try {
            response.body().close();
        } catch (IOException ignored) {
            // nothing to do: the response is discarded anyway
        }
    }

    /** A 2xx answer of a media type the {@link Policy} doesn't read (e.g. a CSV file as a feed). */
    static final class ContentTypeException extends IOException {
        ContentTypeException(String message) {
            super(message);
        }
    }

    /** Fails the read once more than {@code max} bytes arrive. */
    private static final class CappedInputStream extends FilterInputStream {
        private final long max;
        private long count;

        CappedInputStream(InputStream in, long max) {
            super(in);
            this.max = max;
        }

        @Override
        public int read() throws IOException {
            int b = super.read();
            if (b >= 0) {
                count(1);
            }
            return b;
        }

        @Override
        public int read(byte[] buffer, int offset, int length) throws IOException {
            int n = super.read(buffer, offset, length);
            if (n > 0) {
                count(n);
            }
            return n;
        }

        private void count(int n) throws IOException {
            count += n;
            if (count > max) {
                throw new IOException("Response larger than " + max + " bytes");
            }
        }
    }
}
