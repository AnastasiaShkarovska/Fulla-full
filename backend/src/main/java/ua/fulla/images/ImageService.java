package ua.fulla.images;

import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;

/** Upload checks and reads of images (ADR-0007, T-8, T-13). */
@Service
public class ImageService {

    /** 5 MB, the same as {@code spring.servlet.multipart.max-file-size} and the DB CHECK. */
    public static final int MAX_BYTES = 5_242_880;

    private final ImageStore store;

    ImageService(ImageStore store) {
        this.store = store;
    }

    /**
     * Stores an upload of the brand. The type comes from the first bytes of the file only,
     * never from its name or the client's Content-Type (T-13); SVG and anything else is refused.
     */
    UUID upload(UUID brandId, byte[] bytes) {
        if (bytes.length == 0 || bytes.length > MAX_BYTES) {
            throw invalidImage("image must be 1 to " + MAX_BYTES + " bytes");
        }
        String contentType = detectContentType(bytes)
            .orElseThrow(() -> invalidImage("image must be PNG, JPEG or WEBP"));
        return store.save(brandId, contentType, bytes);
    }

    /**
     * A brand tile logo the dev import downloaded from a brand's or a source's own site (not an
     * upload): no uploading brand, so no brand owns it (T-8). The same checks as an upload (1 byte
     * to 5 MB, PNG/JPEG/WEBP by magic bytes); anything else → null, nothing stored. The same bytes
     * as {@code currentId} → {@code currentId}: a run every few hours doesn't add a copy each time.
     */
    public UUID saveFetchedLogo(byte[] bytes, UUID currentId) {
        if (bytes == null || bytes.length == 0 || bytes.length > MAX_BYTES) {
            return null;
        }
        Optional<String> contentType = detectContentType(bytes);
        if (contentType.isEmpty()) {
            return null;
        }
        if (currentId != null && store.get(currentId)
                .map(image -> java.util.Arrays.equals(image.bytes(), bytes)).orElse(false)) {
            return currentId;
        }
        return store.save(null, contentType.get(), bytes);
    }

    /**
     * A private photo of another feature (ADR-0034: a return request): the same checks as an
     * upload (1 byte to 5 MB, PNG/JPEG/WEBP by magic bytes, never by name or Content-Type), stored
     * through {@link ImageStore} but never served by the public endpoint.
     *
     * @throws ApiException 400 IMAGE_INVALID
     */
    public UUID uploadPrivate(byte[] bytes) {
        if (bytes == null || bytes.length == 0 || bytes.length > MAX_BYTES) {
            throw invalidImage("image must be 1 to " + MAX_BYTES + " bytes");
        }
        String contentType = detectContentType(bytes)
            .orElseThrow(() -> invalidImage("image must be PNG, JPEG or WEBP"));
        return store.savePrivate(contentType, bytes);
    }

    /** A private image (type and bytes) for the feature that checked who may see it. */
    public Optional<PrivateImage> privateImage(UUID id) {
        return store.get(id).filter(StoredImage::privateImage)
            .map(image -> new PrivateImage(image.contentType(), image.bytes()));
    }

    /** The bytes and type of a private image. */
    public record PrivateImage(String contentType, byte[] bytes) {}

    /** {@link #detectContentType} for other features: whether these bytes could be stored. */
    public static Optional<String> contentTypeOf(byte[] bytes) {
        return detectContentType(bytes);
    }

    /** The bytes of a stored image (the demo try-on draws a card's own photo, ADR-0030). */
    public Optional<byte[]> bytesOf(UUID id) {
        return store.get(id).filter(image -> !image.privateImage()).map(StoredImage::bytes);
    }

    /** The public read: a private image (a return photo) is unknown here (404). */
    StoredImage get(UUID id) {
        return store.get(id).filter(image -> !image.privateImage())
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "No such image"));
    }

    /** T-8: a card or a profile may reference only an image its own brand uploaded. */
    public boolean isOwnedBy(UUID imageId, UUID brandId) {
        return store.isOwnedBy(imageId, brandId);
    }

    /** Magic bytes: PNG {@code 89 50 4E 47}, JPEG {@code FF D8 FF}, WEBP {@code RIFF????WEBP}. */
    static Optional<String> detectContentType(byte[] bytes) {
        if (startsWith(bytes, 0, 0x89, 'P', 'N', 'G')) {
            return Optional.of("image/png");
        }
        if (startsWith(bytes, 0, 0xFF, 0xD8, 0xFF)) {
            return Optional.of("image/jpeg");
        }
        if (startsWith(bytes, 0, 'R', 'I', 'F', 'F') && startsWith(bytes, 8, 'W', 'E', 'B', 'P')) {
            return Optional.of("image/webp");
        }
        return Optional.empty();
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

    private static ApiException invalidImage(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.IMAGE_INVALID, message);
    }
}
