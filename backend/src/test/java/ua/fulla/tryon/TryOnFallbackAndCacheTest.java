package ua.fulla.tryon;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * POST /api/try-on with a real (here: fake) model (ADR-0030): a failure answers the demo picture
 * with {@code X-Try-On-Mode: fallback}; a real picture is made once per buyer + product + photo,
 * and a new or deleted photo forgets it.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class TryOnFallbackAndCacheTest {

    static final byte[] REAL_PICTURE = png(7, 9);

    /** A stand-in for the Hugging Face provider: counts calls, fails on demand, no suits/other. */
    static class FakeModel implements TryOnProvider {
        final AtomicInteger calls = new AtomicInteger();
        final AtomicBoolean busy = new AtomicBoolean();
        final java.util.List<GarmentType> types = new java.util.concurrent.CopyOnWriteArrayList<>();
        final java.util.List<String> descriptions = new java.util.concurrent.CopyOnWriteArrayList<>();
        /** The «photo of the person» of each call: the buyer's photo, or a picture made before. */
        final java.util.List<byte[]> persons = new java.util.concurrent.CopyOnWriteArrayList<>();
        /** Fail only the calls with a person picture equal to this (step b of a pair). */
        volatile byte[] busyOnPerson;
        volatile String version = "v1";

        @Override
        public String version() {
            return version;
        }

        @Override
        public boolean supports(GarmentType type) {
            return type != null;
        }

        @Override
        public String mode() {
            return "external";
        }

        @Override
        public Result tryOn(Person person, Garment garment) {
            calls.incrementAndGet();
            types.add(garment.type());
            descriptions.add(garment.description());
            persons.add(person.bytes());
            if (busy.get() || (busyOnPerson != null && java.util.Arrays.equals(busyOnPerson, person.bytes()))) {
                throw new TryOnFailedException("the Space's queue is full");
            }
            return new Result("image/png", REAL_PICTURE);
        }
    }

    @TestConfiguration
    static class FakeModelConfig {
        @Bean
        @Primary
        FakeModel fakeModel() {
            return new FakeModel();
        }
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    FakeModel model;

    UUID productId;

    UUID brand;

    @BeforeEach
    void publishedProduct() {
        model.busy.set(false);
        model.calls.set(0);
        model.types.clear();
        model.descriptions.clear();
        model.persons.clear();
        model.busyOnPerson = null;
        model.version = "v1";
        UUID brandId = jdbc.sql("INSERT INTO brand_accounts (email, password_hash) VALUES (:email, 'x') RETURNING id")
            .param("email", "brand-" + UUID.randomUUID() + "@example.com").query(UUID.class).single();
        jdbc.sql("INSERT INTO brand_profiles (brand_id, name) VALUES (:id, 'Lileya')").param("id", brandId).update();
        brand = brandId;
        productId = jdbc.sql("""
                INSERT INTO products (brand_id, name, price_uah, photo_url, product_url, status, published_at,
                                      category)
                VALUES (:brand, 'Сукня льняна', 2400, 'https://cdn.example.com/a.jpg', 'https://shop.example.com/a',
                        'published', now(), 'dresses')
                RETURNING id
                """).param("brand", brandId).query(UUID.class).single();
    }

    @Test
    void aBusyModelAnswersTheDemoPictureAsFallbackAndIsNotCached() throws Exception {
        MockHttpSession buyer = buyerWithPhoto();
        model.busy.set(true);

        mvc.perform(tryOn().session(buyer))
            .andExpect(status().isOk())
            .andExpect(content().contentType("image/png"))
            .andExpect(header().string("X-Try-On-Mode", "fallback"))
            .andExpect(header().string("Cache-Control", "private, no-store"));

        // «Спробувати ще раз» asks the model again, and now gets the real picture.
        model.busy.set(false);
        mvc.perform(tryOn().session(buyer))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Try-On-Mode", "external"))
            .andExpect(content().bytes(REAL_PICTURE));
        assertThat(model.calls.get()).isEqualTo(2);
    }

    @Test
    void theSameTryOnRunsTheModelOnce() throws Exception {
        MockHttpSession buyer = buyerWithPhoto();
        MockHttpSession other = buyerWithPhoto();

        for (int i = 0; i < 3; i++) {
            mvc.perform(tryOn().session(buyer))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Try-On-Mode", "external"))
                .andExpect(content().bytes(REAL_PICTURE));
        }
        assertThat(model.calls.get()).isEqualTo(1);

        // Another buyer is another picture.
        mvc.perform(tryOn().session(other)).andExpect(status().isOk());
        assertThat(model.calls.get()).isEqualTo(2);

        // A new photo: the old picture is forgotten.
        upload(buyer);
        mvc.perform(tryOn().session(buyer)).andExpect(status().isOk());
        assertThat(model.calls.get()).isEqualTo(3);

        // A deleted photo: no try-on, and nothing of it stays in the cache.
        mvc.perform(delete("/api/me/try-on-photo").with(csrf()).session(buyer)).andExpect(status().isNoContent());
        mvc.perform(tryOn().session(buyer)).andExpect(status().isConflict());
        upload(buyer);
        mvc.perform(tryOn().session(buyer)).andExpect(status().isOk());
        assertThat(model.calls.get()).isEqualTo(4);
    }

    @Test
    void theModelIsToldTheGarmentTypeFromTheCategory() throws Exception {
        MockHttpSession buyer = buyerWithPhoto();
        mvc.perform(tryOn().session(buyer)).andExpect(status().isOk());
        category("trousers");
        mvc.perform(tryOn().session(buyer)).andExpect(status().isOk());
        category("shirts");
        mvc.perform(tryOn().session(buyer)).andExpect(status().isOk());
        assertThat(model.types).containsExactly(GarmentType.FULL, GarmentType.LOWER, GarmentType.UPPER);
    }

    @Test
    void aKindOfClothingNoModelHandlesIsRefusedWithoutAFalsePicture() throws Exception {
        MockHttpSession buyer = buyerWithPhoto();
        for (String category : new String[] {"suits", "home", "other"}) {
            category(category);
            mvc.perform(tryOn().session(buyer))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("TRY_ON_GARMENT_UNSUPPORTED"));
        }
        assertThat(model.calls.get()).isZero();
    }

    @Test
    void aWrongPictureOfADressMadeAsATopIsMadeAgain() throws Exception {
        MockHttpSession buyer = buyerWithPhoto();
        // Before: the dress was a top for the model (classified as tops, or before the types).
        category("tops");
        mvc.perform(tryOn().session(buyer)).andExpect(status().isOk());
        mvc.perform(tryOn().session(buyer)).andExpect(status().isOk());
        assertThat(model.calls.get()).isEqualTo(1);

        // Now a dress: the old picture of this buyer and product is not reused, the model runs again.
        category("dresses");
        mvc.perform(tryOn().session(buyer)).andExpect(status().isOk());
        assertThat(model.calls.get()).isEqualTo(2);
        assertThat(model.types).containsExactly(GarmentType.UPPER, GarmentType.FULL);
        // …and only once.
        mvc.perform(tryOn().session(buyer)).andExpect(status().isOk());
        assertThat(model.calls.get()).isEqualTo(2);
    }

    @Test
    void theModelGetsAnEnglishDescriptionFromTheCardsNameColourAndMaterial() throws Exception {
        jdbc.sql("UPDATE products SET colors = CAST(:colors AS jsonb), material = 'Льон 100%' WHERE id = :id")
            .param("colors", "[{\"name\":\"Чорний\"},{\"name\":\"Білий\"}]").param("id", productId).update();
        MockHttpSession buyer = buyerWithPhoto();
        mvc.perform(tryOn().session(buyer)).andExpect(status().isOk());
        assertThat(model.descriptions).containsExactly("black linen dress");
    }

    @Test
    void newSettingsOfTheModelMakeTheCachedPicturesAgain() throws Exception {
        MockHttpSession buyer = buyerWithPhoto();
        mvc.perform(tryOn().session(buyer)).andExpect(status().isOk());
        mvc.perform(tryOn().session(buyer)).andExpect(status().isOk());
        assertThat(model.calls.get()).isEqualTo(1);
        model.version = "v2";
        mvc.perform(tryOn().session(buyer)).andExpect(status().isOk());
        assertThat(model.calls.get()).isEqualTo(2);
    }

    // ---------- «Доповни образ»: two products at once ----------

    @Test
    void aPairDressesTheBaseFirstThenPutsTheAddonOnThatPicture() throws Exception {
        MockHttpSession buyer = buyerWithPhoto();
        UUID addon = product("Жакет", "jackets", "published");

        mvc.perform(tryOnPair(addon, productId).session(buyer))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Try-On-Mode", "external"))
            .andExpect(content().bytes(REAL_PICTURE));
        assertThat(model.calls.get()).isEqualTo(2);
        assertThat(model.types).containsExactly(GarmentType.FULL, GarmentType.UPPER);
        // Step (b): the picture of step (a) is the person.
        assertThat(model.persons.get(1)).isEqualTo(REAL_PICTURE);
        assertThat(model.persons.get(0)).isNotEqualTo(REAL_PICTURE);
    }

    @Test
    void aPairUsesTheCachedBasePictureAndIsCachedUnderItsOwnKey() throws Exception {
        MockHttpSession buyer = buyerWithPhoto();
        UUID addon = product("Жакет", "jackets", "published");
        UUID other = product("Сорочка", "shirts", "published");

        mvc.perform(tryOn().session(buyer)).andExpect(status().isOk());
        assertThat(model.calls.get()).isEqualTo(1);
        // The base comes from the cache: only step (b) runs.
        mvc.perform(tryOnPair(addon, productId).session(buyer)).andExpect(status().isOk());
        assertThat(model.calls.get()).isEqualTo(2);
        // The same pair again: from its own key, nothing runs.
        mvc.perform(tryOnPair(addon, productId).session(buyer)).andExpect(status().isOk());
        assertThat(model.calls.get()).isEqualTo(2);
        // The base alone is still its own picture…
        mvc.perform(tryOn().session(buyer)).andExpect(status().isOk());
        assertThat(model.calls.get()).isEqualTo(2);
        // …and another addon on the same base is another pair (step b only).
        mvc.perform(tryOnPair(other, productId).session(buyer)).andExpect(status().isOk());
        assertThat(model.calls.get()).isEqualTo(3);
        // The addon alone was never made: a single try-on of it runs the model.
        mvc.perform(post("/api/try-on").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"productId\":\"" + addon + "\"}").session(buyer))
            .andExpect(status().isOk());
        assertThat(model.calls.get()).isEqualTo(4);
    }

    @Test
    void aMissingOrUnpublishedBaseIs404AndRunsNothing() throws Exception {
        MockHttpSession buyer = buyerWithPhoto();
        UUID draft = product("Спідниця", "skirts", "draft");
        mvc.perform(tryOnPair(productId, UUID.randomUUID()).session(buyer))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
        mvc.perform(tryOnPair(productId, draft).session(buyer))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
        // A missing addon is 404 too.
        mvc.perform(tryOnPair(UUID.randomUUID(), productId).session(buyer))
            .andExpect(status().isNotFound());
        assertThat(model.calls.get()).isZero();
    }

    @Test
    void anAddonNoModelHandlesIsRefusedLikeOneProduct() throws Exception {
        MockHttpSession buyer = buyerWithPhoto();
        UUID suit = product("Костюм", "suits", "published");
        mvc.perform(tryOnPair(suit, productId).session(buyer))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("TRY_ON_GARMENT_UNSUPPORTED"));
        mvc.perform(tryOnPair(productId, suit).session(buyer))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("TRY_ON_GARMENT_UNSUPPORTED"));
        assertThat(model.calls.get()).isZero();
    }

    @Test
    void aFailedSecondStepAnswersTheDemoFallbackAndIsNotCached() throws Exception {
        MockHttpSession buyer = buyerWithPhoto();
        UUID addon = product("Жакет", "jackets", "published");
        model.busyOnPerson = REAL_PICTURE;

        mvc.perform(tryOnPair(addon, productId).session(buyer))
            .andExpect(status().isOk())
            .andExpect(content().contentType("image/png"))
            .andExpect(header().string("X-Try-On-Mode", "fallback"));
        assertThat(model.calls.get()).isEqualTo(2);

        // «Спробувати ще раз»: the base is cached, step (b) runs again and now works.
        model.busyOnPerson = null;
        mvc.perform(tryOnPair(addon, productId).session(buyer))
            .andExpect(header().string("X-Try-On-Mode", "external"));
        assertThat(model.calls.get()).isEqualTo(3);
    }

    @Test
    void theSameProductAsBaseIsOneProduct() throws Exception {
        MockHttpSession buyer = buyerWithPhoto();
        mvc.perform(tryOnPair(productId, productId).session(buyer)).andExpect(status().isOk());
        mvc.perform(tryOn().session(buyer)).andExpect(status().isOk());
        assertThat(model.calls.get()).isEqualTo(1);
    }

    // ---------- helpers ----------

    private MockHttpServletRequestBuilder tryOnPair(UUID addon, UUID base) {
        return post("/api/try-on").with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"productId\":\"" + addon + "\",\"baseProductId\":\"" + base + "\"}");
    }

    private UUID product(String name, String category, String status) {
        return jdbc.sql("""
                INSERT INTO products (brand_id, name, price_uah, photo_url, product_url, status, published_at,
                                      category)
                VALUES (:brand, :name, 1800, 'https://cdn.example.com/b.jpg', 'https://shop.example.com/b',
                        :status, CASE WHEN :status = 'published' THEN now() END, :category)
                RETURNING id
                """).param("brand", brand).param("name", name).param("status", status).param("category", category)
            .query(UUID.class).single();
    }

    private void category(String category) {
        jdbc.sql("UPDATE products SET category = :category WHERE id = :id")
            .param("category", category).param("id", productId).update();
    }

    private MockHttpServletRequestBuilder tryOn() {
        return post("/api/try-on").with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"productId\":\"" + productId + "\"}");
    }

    private MockHttpSession buyerWithPhoto() throws Exception {
        MockHttpSession session = (MockHttpSession) mvc.perform(post("/api/buyer/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Софія\",\"login\":\"tryon-" + UUID.randomUUID()
                    + "@example.com\",\"password\":\"secret-123\"}"))
            .andExpect(status().isCreated())
            .andReturn().getRequest().getSession(false);
        mvc.perform(post("/api/me/subscription").with(csrf()).session(session)).andExpect(status().isOk());
        upload(session);
        return session;
    }

    private void upload(MockHttpSession buyer) throws Exception {
        mvc.perform(multipart("/api/me/try-on-photo")
                .file(new MockMultipartFile("file", "me.png", "image/png", png(30, 60)))
                .param("consent", "true")
                .with(csrf()).session(buyer))
            .andExpect(status().isCreated());
    }

    private static byte[] png(int width, int height) {
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), "png", out);
            return out.toByteArray();
        } catch (java.io.IOException e) {
            throw new IllegalStateException(e);
        }
    }
}
