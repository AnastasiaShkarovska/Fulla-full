package ua.fulla.products;

import java.util.List;
import java.util.UUID;

/**
 * One valid row of a brand's CSV file (ADR-0017, addendum 2026-12-02 (3)), already checked by the
 * import: {@code sku} («Артикул», ≤ 100 chars) is unique per brand among its CSV cards; name ≤ 100
 * chars; price 1…1 000 000 UAH; {@code oldPriceUah} null or above the price; {@code https://}
 * photos that open as images (Фото 1 + up to four more); an http(s) product link (the product
 * page, Instagram or Telegram); description ≤ 5000 chars or null.
 */
public record CsvImportedCard(
        UUID brandId,
        String sku,
        String name,
        int priceUah,
        Integer oldPriceUah,
        /** The end of the brand's sale; null when none (or without an old price). */
        java.time.Instant saleEndsAt,
        String photoUrl,
        List<String> extraPhotoUrls,
        String productUrl,
        List<ProductSize> sizes,
        List<ProductColor> colors,
        String description,
        ProductCategory category,
        /** Guessed by GenderClassifier from the name and link; not applied over the brand's choice. */
        ProductGender gender) {

    public CsvImportedCard {
        extraPhotoUrls = List.copyOf(extraPhotoUrls);
        sizes = List.copyOf(sizes);
        colors = List.copyOf(colors);
    }

    /** What the cards the file left out became. */
    public record NotInFile(int marked, int unpublished) {}
}
