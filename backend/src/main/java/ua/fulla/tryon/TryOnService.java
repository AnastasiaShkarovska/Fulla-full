package ua.fulla.tryon;

import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;
import ua.fulla.images.ImageService;
import ua.fulla.products.ProductService;
import ua.fulla.products.PublishedPhoto;

/**
 * POST /api/try-on (ADR-0030). Checked in this order: FULLA+ (409 SUBSCRIPTION_REQUIRED), the
 * buyer's photo (409 TRY_ON_PHOTO_REQUIRED), a Published product (404), and — for a real model —
 * a garment type the model handles (409 TRY_ON_GARMENT_UNSUPPORTED: no false picture for a suit,
 * homewear or «other»; the demo has no model and shows any product side by side).
 *
 * <p>A real picture is kept in {@link TryOnCache} (memory only) for the same buyer, product, photo,
 * garment type and provider settings. When the real service fails (a busy free Space, a timeout), the demo picture is answered
 * instead with mode {@code fallback}, so the page can say the service is busy and offer a retry;
 * a fallback is never cached.
 */
@Service
class TryOnService {

    private static final Logger log = LoggerFactory.getLogger(TryOnService.class);

    /** The picture and how it was made: {@code demo}, {@code external} or {@code fallback}. */
    record Picture(String mode, TryOnProvider.Result result) {}

    static final String FALLBACK = "fallback";

    private final PlusService plus;
    private final PlusRepository repository;
    private final ProductService products;
    private final ImageService images;
    private final TryOnProvider provider;
    private final TryOnCache cache;
    private final DemoTryOnProvider demo = new DemoTryOnProvider();

    TryOnService(PlusService plus, PlusRepository repository, ProductService products, ImageService images,
            TryOnProvider provider, TryOnCache cache) {
        this.plus = plus;
        this.repository = repository;
        this.products = products;
        this.images = images;
        this.provider = provider;
        this.cache = cache;
    }

    Picture tryOn(UUID buyerId, UUID productId) {
        plus.requireActive(buyerId);
        PlusRepository.Photo photo = repository.photo(buyerId).orElseThrow(() ->
            new ApiException(HttpStatus.CONFLICT, ErrorCode.TRY_ON_PHOTO_REQUIRED, "No try-on photo"));
        PublishedPhoto product = products.publishedPhoto(productId).orElseThrow(() ->
            new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "No such product"));
        boolean real = !(provider instanceof DemoTryOnProvider);
        GarmentType type = GarmentType.ofCategory(product.category()).orElse(null);
        if (real && !provider.supports(type)) {
            cache.evict(buyerId, productId);
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.TRY_ON_GARMENT_UNSUPPORTED,
                "No try-on model for category " + product.category());
        }
        // The type is part of the key: a picture made for another type (e.g. a dress tried on as a
        // top before the types existed) is never reused.
        TryOnCache.Key key = new TryOnCache.Key(buyerId, productId, photo.uploadedAt(), type, provider.version());
        if (real) {
            TryOnProvider.Result cached = cache.get(key);
            if (cached != null) {
                return new Picture(provider.mode(), cached);
            }
            // Nothing for this exact key: any older picture of this buyer and product (another
            // photo, or a dress made as a top before the garment types) is dropped, not kept.
            cache.evict(buyerId, productId);
        }
        byte[] productImage = product.photoImageId() == null ? null
            : images.bytesOf(product.photoImageId()).orElse(null);
        TryOnProvider.Person person = new TryOnProvider.Person(photo.contentType(), photo.bytes());
        // The card's main photo («Фото 1»): its own upload, or else its URL (never downloaded, A-15).
        TryOnProvider.Garment garment = new TryOnProvider.Garment(product.name(), productImage, product.photoUrl(),
            type, GarmentDescription.of(product.name(), product.color(), product.material(), product.category()));
        try {
            TryOnProvider.Result result = provider.tryOn(person, garment);
            if (real) {
                cache.put(key, result);
            }
            return new Picture(provider.mode(), result);
        } catch (TryOnProvider.TryOnFailedException e) {
            // The product only: never the buyer, the photo or a key.
            log.warn("Try-on of product {} failed ({}): {}", productId, provider.mode(), e.getMessage());
            if (!real) {
                throw failed();
            }
        }
        try {
            return new Picture(FALLBACK, demo.tryOn(person, garment));
        } catch (TryOnProvider.TryOnFailedException e) {
            throw failed();
        }
    }

    private static ApiException failed() {
        return new ApiException(HttpStatus.BAD_GATEWAY, ErrorCode.TRY_ON_FAILED, "Try-on failed");
    }
}
