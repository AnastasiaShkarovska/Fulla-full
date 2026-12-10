package ua.fulla.tryon;

import java.io.IOException;
import java.time.Instant;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import ua.fulla.common.SessionAccount;

/**
 * FULLA+ of the logged-in buyer (ADR-0030), all under {@code /api/me/**}: ROLE_BUYER only
 * (SecurityConfig), CSRF on every write. The buyer always comes from the session.
 * <ul>
 *   <li>{@code GET|POST|DELETE /api/me/subscription}: read, subscribe (demo, no payment), cancel;</li>
 *   <li>{@code GET|POST|DELETE /api/me/try-on-photo}: the private photo, only to its owner.</li>
 * </ul>
 */
@RestController
class PlusController {

    /**
     * @param demo                 always true until there is a payment
     * @param startedAt            when the active subscription started; null when not active
     * @param tryOnPhotoUploadedAt when the try-on photo was uploaded; null = no photo
     */
    record SubscriptionResponse(boolean active, boolean demo, Instant startedAt, Instant tryOnPhotoUploadedAt) {}

    record PhotoResponse(Instant uploadedAt) {}

    private final PlusService service;

    PlusController(PlusService service) {
        this.service = service;
    }

    @GetMapping("/api/me/subscription")
    SubscriptionResponse get(@AuthenticationPrincipal SessionAccount buyer) {
        return response(service.status(buyer.accountId()));
    }

    @PostMapping("/api/me/subscription")
    SubscriptionResponse subscribe(@AuthenticationPrincipal SessionAccount buyer) {
        return response(service.subscribe(buyer.accountId()));
    }

    @DeleteMapping("/api/me/subscription")
    SubscriptionResponse cancel(@AuthenticationPrincipal SessionAccount buyer) {
        return response(service.cancel(buyer.accountId()));
    }

    /** multipart/form-data: {@code file} (the photo) and {@code consent=true}. Replaces the previous photo. */
    @PostMapping("/api/me/try-on-photo")
    @ResponseStatus(HttpStatus.CREATED)
    PhotoResponse upload(@AuthenticationPrincipal SessionAccount buyer,
            @RequestParam(name = "file", required = false) MultipartFile file,
            @RequestParam(name = "consent", required = false, defaultValue = "false") boolean consent)
            throws IOException {
        byte[] bytes = file == null ? new byte[0] : file.getBytes();
        return new PhotoResponse(service.uploadPhoto(buyer.accountId(), bytes, consent));
    }

    /** The owner's photo, never cached by the browser or a proxy. */
    @GetMapping("/api/me/try-on-photo")
    ResponseEntity<byte[]> photo(@AuthenticationPrincipal SessionAccount buyer) {
        PlusRepository.Photo photo = service.photo(buyer.accountId());
        return ResponseEntity.ok()
            .contentType(MediaType.parseMediaType(photo.contentType()))
            .header("X-Content-Type-Options", "nosniff")
            .header(HttpHeaders.CACHE_CONTROL, "private, no-store")
            .body(photo.bytes());
    }

    @DeleteMapping("/api/me/try-on-photo")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void deletePhoto(@AuthenticationPrincipal SessionAccount buyer) {
        service.deletePhoto(buyer.accountId());
    }

    private static SubscriptionResponse response(PlusService.Status status) {
        return new SubscriptionResponse(status.active(), status.demo(), status.startedAt(),
            status.tryOnPhotoUploadedAt());
    }
}
