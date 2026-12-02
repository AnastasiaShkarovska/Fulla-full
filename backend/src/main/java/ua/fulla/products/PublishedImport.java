package ua.fulla.products;

import java.time.Instant;

/**
 * One Published card of a demo import source, as the cap of ADR-0014 (addendum 2026-12-02) needs
 * it: the item's {@code external_id}, the page it was read from (null when the source has none)
 * and the last sync time.
 */
public record PublishedImport(String externalId, String pageUrl, Instant syncedAt) {}
