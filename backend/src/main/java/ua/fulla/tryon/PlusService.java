package ua.fulla.tryon;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;
import ua.fulla.images.ImageService;

/**
 * FULLA+ rules (ADR-0030): the demo subscription and the private try-on photo.
 * - Subscribing and cancelling are idempotent; there is no payment yet (every subscription is a demo).
 * - A photo is uploaded only with an active subscription and the buyer's consent; its owner may
 *   view and delete it at any time, also after cancelling.
 */
@Service
public class PlusService {

    /**
     * The consent the page shows before an upload; stored with the photo exactly as shown
     * (frontend: plusTexts.photoConsent in shared/messages.uk.ts, the same text).
     */
    static final String PHOTO_CONSENT_TEXT =
        "Фото використовується лише для примірки: ми передаємо його сервісу примірки на час створення "
            + "зображення і не показуємо іншим. Ви можете видалити його будь-коли";

    /** The state of FULLA+ for one buyer, as GET /api/me/subscription returns it. */
    record Status(boolean active, boolean demo, Instant startedAt, Instant tryOnPhotoUploadedAt) {}

    private final PlusRepository repository;
    private final TryOnCache tryOnCache;

    PlusService(PlusRepository repository, TryOnCache tryOnCache) {
        this.repository = repository;
        this.tryOnCache = tryOnCache;
    }

    Status status(UUID buyerId) {
        var subscription = repository.subscription(buyerId);
        boolean active = subscription.map(PlusRepository.Subscription::active).orElse(false);
        return new Status(active, true, active ? subscription.get().startedAt() : null,
            repository.photoUploadedAt(buyerId).orElse(null));
    }

    Status subscribe(UUID buyerId) {
        repository.subscribe(buyerId);
        return status(buyerId);
    }

    Status cancel(UUID buyerId) {
        repository.cancel(buyerId);
        return status(buyerId);
    }

    /** Whether the buyer's FULLA+ is active now (also «Вподобане»: FavoritesService's limit). */
    public boolean isActive(UUID buyerId) {
        return repository.subscription(buyerId).map(PlusRepository.Subscription::active).orElse(false);
    }

    /** 409 SUBSCRIPTION_REQUIRED unless the buyer has FULLA+. */
    void requireActive(UUID buyerId) {
        if (!isActive(buyerId)) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.SUBSCRIPTION_REQUIRED, "FULLA+ subscription required");
        }
    }

    /**
     * Stores (or replaces) the buyer's photo. Checked in this order: FULLA+ (409), the consent
     * (400), the image itself — 1 byte to 5 MB, PNG / JPEG / WEBP by magic bytes (400 IMAGE_INVALID).
     */
    Instant uploadPhoto(UUID buyerId, byte[] bytes, boolean consent) {
        requireActive(buyerId);
        if (!consent) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.TRY_ON_CONSENT_REQUIRED,
                "consent must be true", Map.of("consent", ErrorCode.TRY_ON_CONSENT_REQUIRED));
        }
        if (bytes.length == 0 || bytes.length > ImageService.MAX_BYTES) {
            throw invalidImage("image must be 1 to " + ImageService.MAX_BYTES + " bytes");
        }
        String contentType = ImageService.contentTypeOf(bytes)
            .orElseThrow(() -> invalidImage("image must be PNG, JPEG or WEBP"));
        Instant uploadedAt = repository.savePhoto(buyerId, contentType, bytes, PHOTO_CONSENT_TEXT);
        // Pictures of the old photo are useless now.
        tryOnCache.evictBuyer(buyerId);
        return uploadedAt;
    }

    /** The owner's own photo; 404 when there is none. */
    PlusRepository.Photo photo(UUID buyerId) {
        return repository.photo(buyerId).orElseThrow(() ->
            new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "No try-on photo"));
    }

    /** Deletes the photo; deleting a photo that is not there is not an error (idempotent). */
    void deletePhoto(UUID buyerId) {
        repository.deletePhoto(buyerId);
        // No picture made from the deleted photo stays behind, not even in memory.
        tryOnCache.evictBuyer(buyerId);
    }

    private static ApiException invalidImage(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.IMAGE_INVALID, message,
            Map.of("file", ErrorCode.IMAGE_INVALID));
    }
}
