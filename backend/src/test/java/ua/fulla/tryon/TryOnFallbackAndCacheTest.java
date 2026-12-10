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
            if (busy.get()) {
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

    @BeforeEach
    void publishedProduct() {
        model.busy.set(false);
        model.calls.set(0);
        model.types.clear();
        model.descriptions.clear();
        model.version = "v1";
        UUID brandId = jdbc.sql("INSERT INTO brand_accounts (email, password_hash) VALUES (:email, 'x') RETURNING id")
            .param("email", "brand-" + UUID.randomUUID() + "@example.com").query(UUID.class).single();
        jdbc.sql("INSERT INTO brand_profiles (brand_id, name) VALUES (:id, 'Lileya')").param("id", brandId).update();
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

    // ---------- helpers ----------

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
