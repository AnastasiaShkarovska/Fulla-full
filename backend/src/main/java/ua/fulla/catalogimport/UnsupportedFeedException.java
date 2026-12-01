package ua.fulla.catalogimport;

import java.io.IOException;

/**
 * The brand's feed was read but is not a Google Merchant / Facebook XML feed (ADR-0017,
 * addendum 2026-12-02): e.g. a Rozetka/Prom YML ({@code <yml_catalog>}), a CSV file or an HTML
 * page. The import then fails with {@code FEED_FORMAT_UNSUPPORTED} instead of silently reading
 * the site, so the brand knows its feed was not used.
 */
class UnsupportedFeedException extends IOException {

    /** The root element of the XML, or null when the file was not XML at all. */
    private final String root;

    UnsupportedFeedException(String message, String root) {
        super(message);
        this.root = root;
    }

    String root() {
        return root;
    }
}
