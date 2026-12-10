package ua.fulla.tryon;

/**
 * Makes the picture of a buyer wearing a product (ADR-0030). Chosen by {@code fulla.tryon.provider}
 * (TryOnConfig): {@link DemoTryOnProvider} by default, {@link HuggingFaceTryOnProvider} for testing
 * with {@code HF_TOKEN}, {@link ExternalTryOnProvider} for the paid service.
 */
interface TryOnProvider {

    /** {@code demo} or {@code external} (a real model): sent to the page as {@code X-Try-On-Mode}. */
    String mode();

    /**
     * The provider's settings; part of the cache key (TryOnCache), so a change of settings makes
     * the cached pictures again.
     */
    default String version() {
        return mode();
    }

    /**
     * Whether this provider can dress the buyer in this kind of clothing; {@code null} = the card's
     * category has no type (suits, homewear, other). The demo shows any product side by side.
     */
    default boolean supports(GarmentType type) {
        return true;
    }

    /**
     * @throws TryOnFailedException the picture could not be made (the page says «Не вдалося приміряти»)
     */
    Result tryOn(Person person, Garment garment);

    /** The buyer's private photo (PNG / JPEG / WEBP, already checked). */
    record Person(String contentType, byte[] bytes) {}

    /**
     * The product: its name, its photo — the bytes of its own uploaded image, or else only its
     * external https URL (the server never downloads brand URLs, A-15) — its type from the FULLA
     * category ({@code null} = none) and a short English description for the model's prompt.
     */
    record Garment(String name, byte[] imageBytes, String imageUrl, GarmentType type, String description) {}

    /** The picture to show: PNG, JPEG or WEBP. */
    record Result(String contentType, byte[] bytes) {}

    class TryOnFailedException extends RuntimeException {
        TryOnFailedException(String message, Throwable cause) {
            super(message, cause);
        }

        TryOnFailedException(String message) {
            super(message);
        }
    }
}
