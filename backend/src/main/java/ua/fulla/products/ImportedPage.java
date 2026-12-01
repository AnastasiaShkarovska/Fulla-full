package ua.fulla.products;

import java.time.Instant;

/**
 * What the demo import last saw of one page of an imported card (ADR-0014): the page URL, its
 * {@code <lastmod>} as the site gave it (null when the site gives none) and the last sync time.
 */
public record ImportedPage(String pageUrl, String lastmod, Instant syncedAt) {}
