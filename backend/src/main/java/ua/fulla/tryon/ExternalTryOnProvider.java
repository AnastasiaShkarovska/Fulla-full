package ua.fulla.tryon;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import tools.jackson.databind.json.JsonMapper;
import ua.fulla.images.ImageService;

/**
 * A SKELETON for an external virtual try-on service (ADR-0030), used only when
 * {@code fulla.tryon.api-url} and {@code fulla.tryon.api-key} are set; off by default.
 *
 * <p>No real service is chosen yet, so the request shape is a placeholder to adapt to the chosen
 * service's API: {@code POST <api-url>} with {@code Authorization: Bearer <api-key>} and JSON
 * {@code {"personImage": "<base64>", "personContentType": "...", "garmentImage": "<base64>|null",
 * "garmentImageUrl": "...|null", "garmentName": "...", "garmentDescription": "...", "garmentType": "upper|lower|full|null"}}; the answer must be the picture itself
 * (PNG, JPEG or WEBP, checked by magic bytes). The buyer's photo leaves FULLA only here, and only
 * after the team has a processing agreement with the service (ADR-0030).
 */
class ExternalTryOnProvider implements TryOnProvider {

    private final TryOnProperties properties;
    private final HttpClient http;
    private final JsonMapper json = JsonMapper.builder().build();

    ExternalTryOnProvider(TryOnProperties properties) {
        this(properties, HttpClient.newBuilder().connectTimeout(properties.timeout()).build());
    }

    ExternalTryOnProvider(TryOnProperties properties, HttpClient http) {
        this.properties = properties;
        this.http = http;
    }

    @Override
    public String mode() {
        return "external";
    }

    /** Only clothing with a known type (no suits, homewear, other). */
    @Override
    public boolean supports(GarmentType type) {
        return type != null;
    }

    /** For the brands' photos: follows their CDN's redirects (the service's client does not). */
    private static final HttpClient PHOTOS = HttpClient.newBuilder()
        .followRedirects(HttpClient.Redirect.NORMAL)
        .connectTimeout(java.time.Duration.ofSeconds(10))
        .build();

    /** The product photo from its https URL, or null when it can't be had as an image. */
    private byte[] fetchImage(String url) {
        if (url == null || !url.startsWith("https://")) {
            return null;
        }
        try {
            URI uri = URI.create(url);
            HttpRequest request = HttpRequest.newBuilder(uri)
                .timeout(java.time.Duration.ofSeconds(20))
                .header("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
                    + "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")
                .header("Accept", "image/webp,image/png,image/jpeg,image/*;q=0.8")
                .header("Referer", uri.getScheme() + "://" + uri.getHost() + "/")
                .GET()
                .build();
            HttpResponse<byte[]> response = PHOTOS.send(request, HttpResponse.BodyHandlers.ofByteArray());
            byte[] bytes = response.body();
            if (response.statusCode() / 100 != 2 || bytes == null
                    || ImageService.contentTypeOf(bytes).isEmpty()) {
                return null;
            }
            return bytes;
        } catch (IOException | IllegalArgumentException e) {
            return null;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return null;
        }
    }

    @Override
    public Result tryOn(Person person, Garment garment) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("personImage", Base64.getEncoder().encodeToString(person.bytes()));
        body.put("personContentType", person.contentType());
        // A photo only on the brand's site: fetched here, like a browser would, because the
        // brand's site often refuses servers in a data centre (the try-on service's).
        byte[] garmentImage = garment.imageBytes() != null ? garment.imageBytes() : fetchImage(garment.imageUrl());
        body.put("garmentImage",
            garmentImage == null ? null : Base64.getEncoder().encodeToString(garmentImage));
        body.put("garmentImageUrl", garment.imageUrl());
        body.put("garmentName", garment.name());
        body.put("garmentDescription", garment.description());
        body.put("garmentType", garment.type() == null ? null : garment.type().name().toLowerCase(java.util.Locale.ROOT));
        HttpRequest request = HttpRequest.newBuilder(URI.create(properties.apiUrl()))
            .timeout(properties.timeout())
            .header("Authorization", "Bearer " + properties.apiKey())
            .header("Content-Type", "application/json")
            .header("Accept", "image/png, image/jpeg, image/webp")
            .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
            .build();
        HttpResponse<byte[]> response;
        try {
            response = http.send(request, HttpResponse.BodyHandlers.ofByteArray());
        } catch (IOException e) {
            throw new TryOnFailedException("try-on service unreachable", e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new TryOnFailedException("try-on interrupted", e);
        }
        if (response.statusCode() / 100 != 2) {
            throw new TryOnFailedException("try-on service answered " + response.statusCode());
        }
        byte[] bytes = response.body();
        String contentType = ImageService.contentTypeOf(bytes == null ? new byte[0] : bytes)
            .orElseThrow(() -> new TryOnFailedException("try-on service did not answer with an image"));
        return new Result(contentType, bytes);
    }
}
