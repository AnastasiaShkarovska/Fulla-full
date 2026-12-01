package ua.fulla.ops;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.List;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.json.JsonMapper;
import ua.fulla.products.ProductColor;
import ua.fulla.products.ProductSize;

/**
 * One demo brand of {@code resources/dev-seed/*.json} (ADR-0022): a fake account, the profile and
 * the brand's cards as they were in the database they were exported from. Photos are the brand's
 * own {@code https://} URLs (never copied, ADR-0007).
 */
record DemoBrandFixture(Account account, Profile profile, String sourceUrl, List<Product> products) {

    /** A clearly fake login, documented in README («Локальний запуск»). */
    record Account(String email, String password, String contactName) {}

    record Profile(String name, String websiteUrl) {}

    /** {@code status} is DRAFT or PUBLISHED; {@code category} a key of ProductCategory. */
    record Product(String externalId, String name, int priceUah, String photoUrl, String productUrl,
            String status, String category, List<ProductSize> sizes, List<ProductColor> colors,
            String material, String description) {

        boolean published() {
            return "PUBLISHED".equals(status);
        }
    }

    DemoBrandFixture {
        products = List.copyOf(products);
    }

    /** The demo brand Bevza, exported from a local database on 2026-11-30. */
    static final String BEVZA = "dev-seed/bevza-demo.json";

    static DemoBrandFixture load(String classpathLocation) {
        try (InputStream in = new ClassPathResource(classpathLocation).getInputStream()) {
            return JsonMapper.builder().build().readValue(in, DemoBrandFixture.class);
        } catch (IOException e) {
            throw new UncheckedIOException("Can't read the demo fixture " + classpathLocation, e);
        }
    }
}
