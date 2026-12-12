package ua.fulla.tryon;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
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
        return tryOn(buyerId, productId, null);
    }

    /**
     * {@code baseProductId} null (or the same product) = one product on the buyer's photo, as
     * before. Otherwise «Доповни образ»: (a) the base product on the photo — from the cache when it
     * is there — then (b) {@code productId} put on that picture, which is the «photo of the person»
     * for the provider. The pair has its own cache key; a failure of either step answers the demo
     * picture of both with mode {@code fallback}, like one product.
     */
    Picture tryOn(UUID buyerId, UUID productId, UUID baseProductId) {
        plus.requireActive(buyerId);
        PlusRepository.Photo photo = repository.photo(buyerId).orElseThrow(() ->
            new ApiException(HttpStatus.CONFLICT, ErrorCode.TRY_ON_PHOTO_REQUIRED, "No try-on photo"));
        PublishedPhoto product = published(productId);
        if (baseProductId == null || baseProductId.equals(productId)) {
            return single(buyerId, photo, product);
        }
        PublishedPhoto base = published(baseProductId);
        boolean real = !(provider instanceof DemoTryOnProvider);
        GarmentType baseType = supportedType(buyerId, base, real);
        GarmentType type = GarmentType.ofCategory(product.category()).orElse(null);
        if (real && !provider.supports(type)) {
            cache.evictPair(buyerId, baseProductId, productId);
            throw unsupported(product);
        }
        TryOnProvider.Person person = new TryOnProvider.Person(photo.contentType(), photo.bytes());
        TryOnProvider.Garment baseGarment = garment(base, baseType);
        TryOnProvider.Garment addon = garment(product, type);
        if (!real) {
            try {
                return new Picture(provider.mode(), demo.tryOnAll(person, List.of(baseGarment, addon)));
            } catch (TryOnProvider.TryOnFailedException e) {
                throw failed();
            }
        }
        TryOnCache.Key pairKey = new TryOnCache.Key(buyerId, baseProductId, productId, photo.uploadedAt(), type,
            provider.version());
        TryOnProvider.Result cached = cache.get(pairKey);
        if (cached != null) {
            return new Picture(provider.mode(), cached);
        }
        cache.evictPair(buyerId, baseProductId, productId);
        try {
            TryOnProvider.Result first = realPicture(
                new TryOnCache.Key(buyerId, baseProductId, photo.uploadedAt(), baseType, provider.version()),
                person, baseGarment);
            TryOnProvider.Result both = provider.tryOn(
                new TryOnProvider.Person(first.contentType(), first.bytes()), addon);
            cache.put(pairKey, both);
            return new Picture(provider.mode(), both);
        } catch (TryOnProvider.TryOnFailedException e) {
            // The products only: never the buyer, the photo or a key.
            log.warn("Try-on of product {} on {} failed ({}): {}", productId, baseProductId, provider.mode(),
                e.getMessage());
        }
        try {
            return new Picture(FALLBACK, demo.tryOnAll(person, List.of(baseGarment, addon)));
        } catch (TryOnProvider.TryOnFailedException e) {
            throw failed();
        }
    }

    /** At most this many things in one outfit («Приміряти образ»): each is one more real run. */
    static final int MAX_OUTFIT = 3;

    /**
     * «Приміряти образ»: {@code baseIds} (2 or more) worn in order, then {@code productId} on top —
     * each step puts the next thing on the picture of the steps before it. The first step and the
     * pair (first + second) share the cache of {@link #tryOn(UUID, UUID, UUID)}; the longer chains
     * have their own keys. A failure of any step answers the demo picture of all of them with mode
     * {@code fallback}, like one product.
     */
    Picture tryOnOutfit(UUID buyerId, List<UUID> baseIds, UUID productId) {
        List<UUID> ids = new ArrayList<>();
        for (UUID id : baseIds) {
            if (id != null && !ids.contains(id)) {
                ids.add(id);
            }
        }
        ids.remove(productId);
        if (ids.size() < 2) {
            return tryOn(buyerId, productId, ids.isEmpty() ? null : ids.getFirst());
        }
        ids.add(productId);
        if (ids.size() > MAX_OUTFIT) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED,
                "At most " + MAX_OUTFIT + " things in one outfit");
        }
        plus.requireActive(buyerId);
        PlusRepository.Photo photo = repository.photo(buyerId).orElseThrow(() ->
            new ApiException(HttpStatus.CONFLICT, ErrorCode.TRY_ON_PHOTO_REQUIRED, "No try-on photo"));
        boolean real = !(provider instanceof DemoTryOnProvider);
        List<GarmentType> types = new ArrayList<>();
        List<TryOnProvider.Garment> garments = new ArrayList<>();
        for (UUID id : ids) {
            PublishedPhoto thing = published(id);
            GarmentType type = GarmentType.ofCategory(thing.category()).orElse(null);
            if (real && !provider.supports(type)) {
                throw unsupported(thing);
            }
            types.add(type);
            garments.add(garment(thing, type));
        }
        TryOnProvider.Person person = new TryOnProvider.Person(photo.contentType(), photo.bytes());
        if (!real) {
            try {
                return new Picture(provider.mode(), demo.tryOnAll(person, garments));
            } catch (TryOnProvider.TryOnFailedException e) {
                throw failed();
            }
        }
        try {
            TryOnProvider.Result current = realPicture(
                new TryOnCache.Key(buyerId, ids.getFirst(), photo.uploadedAt(), types.getFirst(), provider.version()),
                person, garments.getFirst());
            for (int i = 1; i < ids.size(); i++) {
                // The pair has the key of tryOn(buyer, second, first); longer chains a key of their prefix.
                UUID base = i == 1 ? ids.getFirst() : chainId(ids.subList(0, i));
                TryOnCache.Key key = new TryOnCache.Key(buyerId, base, ids.get(i), photo.uploadedAt(), types.get(i),
                    provider.version());
                TryOnProvider.Result step = cache.get(key);
                if (step == null) {
                    step = provider.tryOn(new TryOnProvider.Person(current.contentType(), current.bytes()),
                        garments.get(i));
                    cache.put(key, step);
                }
                current = step;
            }
            return new Picture(provider.mode(), current);
        } catch (TryOnProvider.TryOnFailedException e) {
            // The products only: never the buyer, the photo or a key.
            log.warn("Try-on of outfit {} failed ({}): {}", ids, provider.mode(), e.getMessage());
        }
        try {
            return new Picture(FALLBACK, demo.tryOnAll(person, garments));
        } catch (TryOnProvider.TryOnFailedException e) {
            throw failed();
        }
    }

    /** A stable id of the things worn so far (the «base» of the next step's cache key). */
    static UUID chainId(List<UUID> ids) {
        StringBuilder joined = new StringBuilder("outfit");
        for (UUID id : ids) {
            joined.append(':').append(id);
        }
        return UUID.nameUUIDFromBytes(joined.toString().getBytes(StandardCharsets.UTF_8));
    }

    /** One product on the buyer's photo (the behaviour of ADR-0030). */
    private Picture single(UUID buyerId, PlusRepository.Photo photo, PublishedPhoto product) {
        UUID productId = product.id();
        boolean real = !(provider instanceof DemoTryOnProvider);
        GarmentType type = supportedType(buyerId, product, real);
        // The type is part of the key: a picture made for another type (e.g. a dress tried on as a
        // top before the types existed) is never reused.
        TryOnCache.Key key = new TryOnCache.Key(buyerId, productId, photo.uploadedAt(), type, provider.version());
        TryOnProvider.Person person = new TryOnProvider.Person(photo.contentType(), photo.bytes());
        TryOnProvider.Garment garment = garment(product, type);
        try {
            if (real) {
                return new Picture(provider.mode(), realPicture(key, person, garment));
            }
            return new Picture(provider.mode(), provider.tryOn(person, garment));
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

    /**
     * A real picture of one product: from the cache, else made and kept. Nothing for this exact key:
     * any older picture of this buyer and product (another photo, or a dress made as a top before
     * the garment types) is dropped, not kept.
     */
    private TryOnProvider.Result realPicture(TryOnCache.Key key, TryOnProvider.Person person,
            TryOnProvider.Garment garment) {
        TryOnProvider.Result cached = cache.get(key);
        if (cached != null) {
            return cached;
        }
        cache.evict(key.buyerId(), key.productId());
        TryOnProvider.Result result = provider.tryOn(person, garment);
        cache.put(key, result);
        return result;
    }

    private PublishedPhoto published(UUID productId) {
        return products.publishedPhoto(productId).orElseThrow(() ->
            new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "No such product"));
    }

    /** The product's garment type; 409 when a real model can't dress it (the demo shows any). */
    private GarmentType supportedType(UUID buyerId, PublishedPhoto product, boolean real) {
        GarmentType type = GarmentType.ofCategory(product.category()).orElse(null);
        if (real && !provider.supports(type)) {
            cache.evict(buyerId, product.id());
            throw unsupported(product);
        }
        return type;
    }

    /** The card's main photo («Фото 1»): its own upload, or else its URL (never downloaded, A-15). */
    private TryOnProvider.Garment garment(PublishedPhoto product, GarmentType type) {
        byte[] productImage = product.photoImageId() == null ? null
            : images.bytesOf(product.photoImageId()).orElse(null);
        return new TryOnProvider.Garment(product.name(), productImage, product.photoUrl(), type,
            GarmentDescription.of(product.name(), product.color(), product.material(), product.category()));
    }

    private static ApiException unsupported(PublishedPhoto product) {
        return new ApiException(HttpStatus.CONFLICT, ErrorCode.TRY_ON_GARMENT_UNSUPPORTED,
            "No try-on model for category " + product.category());
    }

    private static ApiException failed() {
        return new ApiException(HttpStatus.BAD_GATEWAY, ErrorCode.TRY_ON_FAILED, "Try-on failed");
    }
}
