package ua.fulla.images;

import java.time.Instant;
import java.util.UUID;

/**
 * A row of {@code images} (data-model.md §2.4). Never updated: a new image gets a new ID.
 * {@code privateImage}: a photo of a return request (ADR-0034), never served by the public
 * {@code GET /api/images/{id}}.
 */
record StoredImage(
        UUID id,
        UUID uploadedBy,
        String contentType,
        int sizeBytes,
        byte[] bytes,
        Instant createdAt,
        boolean privateImage) {}
