package ua.fulla.catalogimport;

import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Arrays;
import java.util.Optional;
import java.util.Set;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * «Фото не відкривається як зображення» of the CSV import (ADR-0017, addendum 2026-12-02 (3)):
 * the only place where the server opens a photo URL a brand entered. It reads the first bytes and
 * tells whether they are an image; nothing is stored or copied.
 * <ul>
 *   <li>{@code https} on port 443 only, no user info; at most 3 redirects, each checked again;</li>
 *   <li>every address of the host must be public ({@link AddressGuard}: no loopback, private,
 *       link-local / cloud metadata …);</li>
 *   <li>{@code Range: bytes=0-63}, at most 64 bytes read, 10 s per request, no retries;</li>
 *   <li>an image = PNG, JPEG, WEBP, GIF or AVIF by its magic bytes (never by the extension or
 *       the {@code Content-Type}).</li>
 * </ul>
 * Tests replace this bean (no network in tests).
 */
@Component
class PhotoCheck {

    /** How far the bytes are read: enough for every signature below. */
    static final int HEAD_BYTES = 64;
    static final Duration TIMEOUT = Duration.ofSeconds(10);
    private static final int MAX_REDIRECTS = 3;
    private static final Set<Integer> REDIRECTS = Set.of(301, 302, 303, 307, 308);

    private final HttpClient client;
    private final PoliteFetcher.Resolver resolver;
    private final String userAgent;

    @Autowired
    PhotoCheck(BrandImportProperties properties) {
        this(HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(TIMEOUT)
                .build(),
            InetAddress::getAllByName,
            properties.userAgent());
    }

    PhotoCheck(HttpClient client, PoliteFetcher.Resolver resolver, String userAgent) {
        this.client = client;
        this.resolver = resolver;
        this.userAgent = userAgent;
    }

    /** Whether the URL opens as an image. Any failure (unsafe URL, timeout, 404, HTML) is "no". */
    boolean isImage(String url) {
        try {
            URI uri = safeUri(url);
            for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
                HttpResponse<InputStream> response = client.send(HttpRequest.newBuilder(uri)
                        .timeout(TIMEOUT)
                        .header("User-Agent", userAgent)
                        .header("Accept", "image/*")
                        .header("Range", "bytes=0-" + (HEAD_BYTES - 1))
                        .GET()
                        .build(),
                    HttpResponse.BodyHandlers.ofInputStream());
                try (InputStream body = response.body()) {
                    if (REDIRECTS.contains(response.statusCode())) {
                        Optional<String> location = response.headers().firstValue("Location");
                        if (location.isEmpty()) {
                            return false;
                        }
                        uri = safeUri(uri.resolve(location.get()).toString());
                        continue;
                    }
                    if (response.statusCode() != 200 && response.statusCode() != 206) {
                        return false;
                    }
                    return isImageHead(body.readNBytes(HEAD_BYTES));
                }
            }
            return false;
        } catch (IOException | IllegalArgumentException e) {
            return false;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    /** {@code https://host[:443]/…} without user info, whose every address is public. */
    URI safeUri(String url) throws IOException {
        URI uri;
        try {
            uri = new URI(url);
        } catch (URISyntaxException e) {
            throw new UnsafeUrlException("Not a URL: " + url);
        }
        if (!"https".equals(uri.getScheme()) || uri.getHost() == null || uri.getHost().isEmpty()) {
            throw new UnsafeUrlException("Not an https URL: " + url);
        }
        if (uri.getPort() != -1 && uri.getPort() != 443) {
            throw new UnsafeUrlException("Only port 443 is allowed: " + url);
        }
        if (uri.getRawUserInfo() != null) {
            throw new UnsafeUrlException("User info is not allowed: " + url);
        }
        InetAddress[] addresses = resolver.resolve(uri.getHost());
        if (addresses.length == 0 || !Arrays.stream(addresses).allMatch(AddressGuard::isPublic)) {
            throw new UnsafeUrlException(uri.getHost() + " resolves to a non-public address");
        }
        return uri;
    }

    /** PNG, JPEG, WEBP, GIF or AVIF by the first bytes. */
    static boolean isImageHead(byte[] head) {
        return startsWith(head, 0, 0x89, 'P', 'N', 'G')
            || startsWith(head, 0, 0xFF, 0xD8, 0xFF)
            || (startsWith(head, 0, 'R', 'I', 'F', 'F') && startsWith(head, 8, 'W', 'E', 'B', 'P'))
            || startsWith(head, 0, 'G', 'I', 'F', '8')
            || startsWith(head, 4, 'f', 't', 'y', 'p', 'a', 'v', 'i', 'f')
            || startsWith(head, 4, 'f', 't', 'y', 'p', 'a', 'v', 'i', 's');
    }

    private static boolean startsWith(byte[] bytes, int offset, int... expected) {
        if (bytes.length < offset + expected.length) {
            return false;
        }
        for (int i = 0; i < expected.length; i++) {
            if ((bytes[offset + i] & 0xFF) != expected[i]) {
                return false;
            }
        }
        return true;
    }
}
