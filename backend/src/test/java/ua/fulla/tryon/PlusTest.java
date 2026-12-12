package ua.fulla.tryon;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * FULLA+ (ADR-0030): the demo subscription, the private try-on photo and POST /api/try-on.
 * Only a registered buyer, only with the subscription; the photo only to its owner; deleting it
 * removes the row.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
// Never the real Space from a test, even with FULLA_TRYON_PROVIDER / HF_TOKEN in the shell.
@TestPropertySource(properties = "fulla.tryon.provider=demo")
class PlusTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    UUID productId;

    final java.util.Map<MockHttpSession, UUID> ids = new java.util.HashMap<>();

    @BeforeEach
    void publishedProduct() {
        UUID brandId = jdbc.sql("INSERT INTO brand_accounts (email, password_hash) VALUES (:email, 'x') RETURNING id")
            .param("email", "brand-" + UUID.randomUUID() + "@example.com").query(UUID.class).single();
        jdbc.sql("INSERT INTO brand_profiles (brand_id, name) VALUES (:id, 'Lileya')").param("id", brandId).update();
        productId = jdbc.sql("""
                INSERT INTO products (brand_id, name, price_uah, photo_url, product_url, status, published_at)
                VALUES (:brand, 'Сукня льняна', 2400, 'https://cdn.example.com/a.jpg', 'https://shop.example.com/a',
                        'published', now())
                RETURNING id
                """).param("brand", brandId).query(UUID.class).single();
    }

    @Test
    void aGuestIsSentToLoginAndABrandIsRefused() throws Exception {
        mvc.perform(get("/api/me/subscription"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.code").value("UNAUTHENTICATED"));
        mvc.perform(post("/api/me/subscription").with(csrf())).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/me/try-on-photo")).andExpect(status().isUnauthorized());
        mvc.perform(tryOn(productId)).andExpect(status().isUnauthorized());

        mvc.perform(get("/api/me/subscription").with(user("brand").roles("BRAND")))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("FORBIDDEN"));
        mvc.perform(tryOn(productId).with(user("brand").roles("BRAND"))).andExpect(status().isForbidden());
    }

    @Test
    void subscribeIsADemoAndCancelEndsIt() throws Exception {
        MockHttpSession buyer = buyer();
        mvc.perform(get("/api/me/subscription").session(buyer))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.active").value(false))
            .andExpect(jsonPath("$.demo").value(true))
            .andExpect(jsonPath("$.startedAt").isEmpty())
            .andExpect(jsonPath("$.tryOnPhotoUploadedAt").isEmpty());

        mvc.perform(post("/api/me/subscription").with(csrf()).session(buyer))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.active").value(true))
            .andExpect(jsonPath("$.startedAt").isNotEmpty());
        // A second click changes nothing.
        mvc.perform(post("/api/me/subscription").with(csrf()).session(buyer))
            .andExpect(jsonPath("$.active").value(true));
        // Without the CSRF token nothing happens.
        mvc.perform(delete("/api/me/subscription").session(buyer)).andExpect(status().isForbidden());

        mvc.perform(delete("/api/me/subscription").with(csrf()).session(buyer))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.active").value(false));
        assertThat(jdbc.sql("SELECT status FROM buyer_subscriptions WHERE buyer_id = :id")
            .param("id", ids.get(buyer)).query(String.class).list()).containsExactly("canceled");
    }

    @Test
    void thePhotoAndTheTryOnNeedTheSubscription() throws Exception {
        MockHttpSession buyer = buyer();
        upload(buyer, png(), true)
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("SUBSCRIPTION_REQUIRED"));
        mvc.perform(tryOn(productId).session(buyer))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("SUBSCRIPTION_REQUIRED"));

        subscribe(buyer);
        mvc.perform(tryOn(productId).session(buyer))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("TRY_ON_PHOTO_REQUIRED"));

        // After cancelling, the try-on is refused again even with a photo.
        upload(buyer, png(), true).andExpect(status().isCreated());
        mvc.perform(delete("/api/me/subscription").with(csrf()).session(buyer)).andExpect(status().isOk());
        mvc.perform(tryOn(productId).session(buyer))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("SUBSCRIPTION_REQUIRED"));
    }

    @Test
    void theUploadNeedsTheConsentAndARealImage() throws Exception {
        MockHttpSession buyer = buyer();
        subscribe(buyer);
        upload(buyer, png(), false)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("TRY_ON_CONSENT_REQUIRED"))
            .andExpect(jsonPath("$.error.fields.consent").value("TRY_ON_CONSENT_REQUIRED"));
        upload(buyer, "<svg></svg>".getBytes(), true)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("IMAGE_INVALID"));
        upload(buyer, new byte[0], true)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("IMAGE_INVALID"));
        assertThat(photoRows(buyer)).isZero();
    }

    @Test
    void onlyTheOwnerSeesThePhotoAndDeletingRemovesIt() throws Exception {
        MockHttpSession owner = buyer();
        subscribe(owner);
        byte[] photo = png();
        upload(owner, photo, true)
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.uploadedAt").isNotEmpty());
        mvc.perform(get("/api/me/subscription").session(owner))
            .andExpect(jsonPath("$.tryOnPhotoUploadedAt").isNotEmpty());

        mvc.perform(get("/api/me/try-on-photo").session(owner))
            .andExpect(status().isOk())
            .andExpect(content().contentType("image/png"))
            .andExpect(header().string("Cache-Control", "private, no-store"))
            .andExpect(header().string("X-Content-Type-Options", "nosniff"))
            .andExpect(content().bytes(photo));
        // The consent is stored as the exact text shown.
        assertThat(jdbc.sql("SELECT consent_text FROM buyer_try_on_photos WHERE buyer_id = :id")
            .param("id", ids.get(owner)).query(String.class).single())
            .isEqualTo(PlusService.PHOTO_CONSENT_TEXT);

        // Another buyer (even with FULLA+) gets only their own photo: none.
        MockHttpSession other = buyer();
        subscribe(other);
        mvc.perform(get("/api/me/try-on-photo").session(other))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
        // The public image endpoint never serves it: it is not in the images table.
        assertThat(jdbc.sql("SELECT count(*) FROM images WHERE bytes = :bytes").param("bytes", photo)
            .query(Long.class).single()).isZero();

        mvc.perform(delete("/api/me/try-on-photo").session(owner)).andExpect(status().isForbidden());
        mvc.perform(delete("/api/me/try-on-photo").with(csrf()).session(owner)).andExpect(status().isNoContent());
        mvc.perform(get("/api/me/try-on-photo").session(owner)).andExpect(status().isNotFound());
        mvc.perform(get("/api/me/subscription").session(owner))
            .andExpect(jsonPath("$.tryOnPhotoUploadedAt").isEmpty());
        assertThat(photoRows(owner)).isZero();
        // Deleting again is fine.
        mvc.perform(delete("/api/me/try-on-photo").with(csrf()).session(owner)).andExpect(status().isNoContent());
    }

    @Test
    void aNewPhotoReplacesTheOldOne() throws Exception {
        MockHttpSession buyer = buyer();
        subscribe(buyer);
        upload(buyer, png(), true).andExpect(status().isCreated());
        byte[] jpeg = image("jpg");
        upload(buyer, jpeg, true).andExpect(status().isCreated());
        mvc.perform(get("/api/me/try-on-photo").session(buyer))
            .andExpect(content().contentType("image/jpeg"))
            .andExpect(content().bytes(jpeg));
        assertThat(photoRows(buyer)).isEqualTo(1);
    }

    @Test
    void theDemoTryOnReturnsAPicture() throws Exception {
        MockHttpSession buyer = buyer();
        subscribe(buyer);
        upload(buyer, png(), true).andExpect(status().isCreated());

        byte[] picture = mvc.perform(tryOn(productId).session(buyer))
            .andExpect(status().isOk())
            .andExpect(content().contentType("image/png"))
            .andExpect(header().string("X-Try-On-Mode", "demo"))
            .andExpect(header().string("Cache-Control", "private, no-store"))
            .andReturn().getResponse().getContentAsByteArray();
        BufferedImage image = ImageIO.read(new ByteArrayInputStream(picture));
        assertThat(image.getHeight()).isEqualTo(DemoTryOnProvider.BANNER_HEIGHT + DemoTryOnProvider.PANEL_HEIGHT);

        mvc.perform(tryOn(UUID.randomUUID()).session(buyer))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
        jdbc.sql("UPDATE products SET status = 'draft', published_at = NULL WHERE id = :id")
            .param("id", productId).update();
        mvc.perform(tryOn(productId).session(buyer)).andExpect(status().isNotFound());
        mvc.perform(post("/api/try-on").with(csrf()).session(buyer)
                .contentType(MediaType.APPLICATION_JSON).content("{}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void theDemoPutsBothProductsOfAPairOnOnePicture() throws Exception {
        MockHttpSession buyer = buyer();
        subscribe(buyer);
        upload(buyer, png(), true).andExpect(status().isCreated());
        UUID addon = jdbc.sql("""
                INSERT INTO products (brand_id, name, price_uah, photo_url, product_url, status, published_at)
                SELECT brand_id, 'Жакет', 1800, 'https://cdn.example.com/b.jpg', 'https://shop.example.com/b',
                       'published', now()
                FROM products WHERE id = :id
                RETURNING id
                """).param("id", productId).query(UUID.class).single();

        BufferedImage one = ImageIO.read(new ByteArrayInputStream(mvc.perform(tryOn(addon).session(buyer))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray()));
        BufferedImage both = ImageIO.read(new ByteArrayInputStream(mvc.perform(post("/api/try-on").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"productId\":\"" + addon + "\",\"baseProductId\":\"" + productId + "\"}")
                .session(buyer))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Try-On-Mode", "demo"))
            .andReturn().getResponse().getContentAsByteArray()));
        // The photo, then the main product, then the addon: one panel more than one product.
        assertThat(both.getHeight()).isEqualTo(one.getHeight());
        assertThat(both.getWidth()).isGreaterThan(one.getWidth());

        mvc.perform(post("/api/try-on").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"productId\":\"" + addon + "\",\"baseProductId\":\"" + UUID.randomUUID() + "\"}")
                .session(buyer))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
    }

    // ---------- helpers ----------

    private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder tryOn(UUID id) {
        return post("/api/try-on").with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"productId\":\"" + id + "\"}");
    }

    private void subscribe(MockHttpSession buyer) throws Exception {
        mvc.perform(post("/api/me/subscription").with(csrf()).session(buyer)).andExpect(status().isOk());
    }

    private ResultActions upload(MockHttpSession buyer, byte[] bytes, boolean consent) throws Exception {
        var request = multipart("/api/me/try-on-photo")
            .file(new MockMultipartFile("file", "me.png", "image/png", bytes));
        if (consent) {
            request.param("consent", "true");
        }
        return mvc.perform(request.with(csrf()).session(buyer));
    }

    private MockHttpSession buyer() throws Exception {
        String email = "plus-" + UUID.randomUUID() + "@example.com";
        MockHttpSession session = (MockHttpSession) mvc.perform(post("/api/buyer/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Софія\",\"login\":\"" + email + "\",\"password\":\"secret-123\"}"))
            .andExpect(status().isCreated())
            .andReturn().getRequest().getSession(false);
        ids.put(session, jdbc.sql("SELECT id FROM buyer_accounts WHERE email = :email").param("email", email)
            .query(UUID.class).single());
        return session;
    }

    /** The buyer's rows only: other tests share the database. */
    private long photoRows(MockHttpSession buyer) {
        return jdbc.sql("SELECT count(*) FROM buyer_try_on_photos WHERE buyer_id = :id")
            .param("id", ids.get(buyer)).query(Long.class).single();
    }

    private static byte[] png() throws Exception {
        return image("png");
    }

    private static byte[] image(String format) throws Exception {
        BufferedImage image = new BufferedImage(30, 60, BufferedImage.TYPE_INT_RGB);
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            ImageIO.write(image, format, out);
            return out.toByteArray();
        }
    }
}
