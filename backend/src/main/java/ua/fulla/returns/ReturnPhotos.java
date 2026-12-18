package ua.fulla.returns;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.multipart.MultipartFile;
import ua.fulla.images.ImageService;

/** The HTTP side of return photos: reading the uploads and serving a private photo (ADR-0034). */
final class ReturnPhotos {

    private ReturnPhotos() {}

    static List<ReturnService.Photo> read(List<MultipartFile> files) {
        if (files == null) {
            return List.of();
        }
        return files.stream().map(file -> {
            try {
                return new ReturnService.Photo(file.getBytes());
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        }).toList();
    }

    /** Private: never cached by a shared cache, never sniffed as another type. */
    static ResponseEntity<byte[]> serve(ImageService.PrivateImage image) {
        return ResponseEntity.ok()
            .contentType(MediaType.parseMediaType(image.contentType()))
            .header("X-Content-Type-Options", "nosniff")
            .cacheControl(CacheControl.noStore().cachePrivate())
            .header(HttpHeaders.CONTENT_DISPOSITION, "inline")
            .body(image.bytes());
    }
}
