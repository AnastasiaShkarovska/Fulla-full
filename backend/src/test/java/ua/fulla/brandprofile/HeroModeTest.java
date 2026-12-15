package ua.fulla.brandprofile;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * ADR-0032 «Банер бренду: три режими»: heroMode + heroPhotoUrl + heroPhotoUrl2 of
 * PUT /api/brand/profile and heroMode + heroPhotoUrls of GET /api/brands.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class HeroModeTest {

    static final String WIDE_PHOTO = "https://cdn.brand.example.com/wide.jpg";
    static final String LEFT = "https://cdn.brand.example.com/left.jpg";
    static final String RIGHT = "https://cdn.brand.example.com/right.jpg";
    static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D, 'I', 'H', 'D', 'R'};

    @Autowired
    MockMvc mvc;

    @Test
    void aNewBrandIsAutoWithoutPhotos() throws Exception {
        String name = unique();
        MockHttpSession brand = brand(name);
        mvc.perform(get("/api/brand/profile").session(brand))
            .andExpect(jsonPath("$.heroMode").value("AUTO"))
            .andExpect(jsonPath("$.heroPhotoUrl").isEmpty())
            .andExpect(jsonPath("$.heroPhotoUrl2").isEmpty());
    }

    @Test
    void wideNeedsTheFirstPhoto() throws Exception {
        String name = unique();
        MockHttpSession brand = brand(name);
        save(brand, name, "WIDE", null, null)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("PROFILE_INVALID"))
            .andExpect(jsonPath("$.error.fields.heroPhotoUrl").value("PROFILE_INVALID"));
        save(brand, name, "WIDE", WIDE_PHOTO, null)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.heroMode").value("WIDE"))
            .andExpect(jsonPath("$.heroPhotoUrl").value(WIDE_PHOTO));
        // clearing the photo of the current mode is refused, nothing changes
        save(brand, name, null, "", null).andExpect(status().isBadRequest());
        mvc.perform(get("/api/brand/profile").session(brand)).andExpect(jsonPath("$.heroPhotoUrl").value(WIDE_PHOTO));
    }

    @Test
    void pairNeedsBothPhotosInItsOrder() throws Exception {
        String name = unique();
        MockHttpSession brand = brand(name);
        save(brand, name, "PAIR", LEFT, null)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.heroPhotoUrl2").value("PROFILE_INVALID"))
            .andExpect(jsonPath("$.error.fields.heroPhotoUrl").doesNotExist());
        save(brand, name, "PAIR", null, null)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.heroPhotoUrl").value("PROFILE_INVALID"))
            .andExpect(jsonPath("$.error.fields.heroPhotoUrl2").value("PROFILE_INVALID"));
        save(brand, name, "PAIR", LEFT, RIGHT)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.heroMode").value("PAIR"))
            .andExpect(jsonPath("$.heroPhotoUrl").value(LEFT))
            .andExpect(jsonPath("$.heroPhotoUrl2").value(RIGHT));
    }

    @Test
    void autoNeedsNoPhotosAndKeepsTheStoredOnes() throws Exception {
        String name = unique();
        MockHttpSession brand = brand(name);
        save(brand, name, "PAIR", LEFT, RIGHT).andExpect(status().isOk());
        save(brand, name, "AUTO", null, null)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.heroMode").value("AUTO"))
            .andExpect(jsonPath("$.heroPhotoUrl").value(LEFT))
            .andExpect(jsonPath("$.heroPhotoUrl2").value(RIGHT));
        // back to its own mode without sending the photos again
        save(brand, name, "PAIR", null, null).andExpect(status().isOk());
        // AUTO may clear them too
        save(brand, name, "AUTO", "", "").andExpect(status().isOk())
            .andExpect(jsonPath("$.heroPhotoUrl").isEmpty())
            .andExpect(jsonPath("$.heroPhotoUrl2").isEmpty());
    }

    @Test
    void anUnknownModeIsRefused() throws Exception {
        String name = unique();
        MockHttpSession brand = brand(name);
        save(brand, name, "BIG", null, null)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("PROFILE_INVALID"))
            .andExpect(jsonPath("$.error.fields.heroMode").value("PROFILE_INVALID"));
    }

    @Test
    void onlyHttpsOrTheBrandsOwnUpload() throws Exception {
        String name = unique();
        MockHttpSession brand = brand(name);
        for (String bad : new String[] {"http://cdn.example.com/a.jpg", "javascript:alert(1)", "/api/images/nope",
                "/api/images/" + UUID.randomUUID(), "data:image/png;base64,AA"}) {
            save(brand, name, "PAIR", LEFT, bad)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.heroPhotoUrl2").value("PROFILE_INVALID"));
        }
        String own = "/api/images/" + upload(brand);
        save(brand, name, "WIDE", own.toUpperCase().replace("/API/IMAGES/", "/api/images/"), null)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.heroPhotoUrl").value(own));

        // another brand's upload: refused, nothing saved
        String otherName = unique();
        MockHttpSession other = brand(otherName);
        save(other, otherName, "WIDE", own, null)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("PROFILE_INVALID"))
            .andExpect(jsonPath("$.error.fields.heroPhotoUrl").value("PROFILE_INVALID"));
        mvc.perform(get("/api/brand/profile").session(other))
            .andExpect(jsonPath("$.heroMode").value("AUTO"))
            .andExpect(jsonPath("$.heroPhotoUrl").isEmpty());
    }

    @Test
    void theBrandListCarriesTheModeAndThePhotosInOrder() throws Exception {
        String name = unique();
        MockHttpSession brand = brand(name);
        save(brand, name, "AUTO", null, null).andExpect(status().isOk()); // consent: publishing needs it
        publishACard(brand);
        String entry = "$[?(@.name == '" + name + "')]";
        mvc.perform(get("/api/brands"))
            .andExpect(jsonPath(entry + ".heroMode").value(contains("AUTO")))
            .andExpect(jsonPath(entry + ".heroPhotoUrls").value(contains(empty())))
            .andExpect(jsonPath(entry + ".heroPhotoUrl").value(contains((Object) null)));

        save(brand, name, "PAIR", RIGHT, LEFT).andExpect(status().isOk());
        mvc.perform(get("/api/brands"))
            .andExpect(jsonPath(entry + ".heroMode").value(contains("PAIR")))
            .andExpect(jsonPath(entry + ".heroPhotoUrls").value(contains(List.of(RIGHT, LEFT))))
            .andExpect(jsonPath(entry + ".heroPhotoUrl").value(contains(RIGHT)));

        save(brand, name, "WIDE", WIDE_PHOTO, null).andExpect(status().isOk());
        mvc.perform(get("/api/brands"))
            .andExpect(jsonPath(entry + ".heroMode").value(contains("WIDE")))
            .andExpect(jsonPath(entry + ".heroPhotoUrls").value(contains(List.of(WIDE_PHOTO))));

        // AUTO keeps the stored photos, but the list never shows them
        save(brand, name, "AUTO", null, null).andExpect(status().isOk());
        mvc.perform(get("/api/brands"))
            .andExpect(jsonPath(entry + ".heroMode").value(contains("AUTO")))
            .andExpect(jsonPath(entry + ".heroPhotoUrls").value(contains(empty())));
    }

    // ---------- helpers ----------

    private static String unique() {
        return "Hero " + UUID.randomUUID().toString().substring(0, 6);
    }

    private static String json(String value) {
        return value == null ? "null" : "\"" + value + "\"";
    }

    private ResultActions save(MockHttpSession brand, String name, String mode, String photo, String photo2)
            throws Exception {
        return mvc.perform(put("/api/brand/profile").with(csrf()).session(brand)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"name\":\"" + name + "\",\"logoImageId\":null,\"logoUrl\":null,\"consentGiven\":true,"
                + "\"heroMode\":" + json(mode) + ",\"heroPhotoUrl\":" + json(photo)
                + ",\"heroPhotoUrl2\":" + json(photo2) + "}"));
    }

    private String upload(MockHttpSession brand) throws Exception {
        String body = mvc.perform(multipart("/api/images")
                .file(new MockMultipartFile("file", "hero.png", "image/png", PNG)).with(csrf()).session(brand))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.id");
    }

    private void publishACard(MockHttpSession brand) throws Exception {
        String body = mvc.perform(post("/api/brand/products").with(csrf()).session(brand)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Сукня\",\"priceUah\":2400,\"photoImageId\":null,"
                    + "\"photoUrl\":\"https://cdn.example.com/x.jpg\",\"productUrl\":\"https://brand.example.com/x\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(body, "$.id");
        mvc.perform(post("/api/brand/products/" + id + "/publish").with(csrf()).session(brand))
            .andExpect(status().isOk());
    }

    private MockHttpSession brand(String name) throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/brand/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"brand-" + UUID.randomUUID() + "@example.com\",\"password\":\"secret-123\","
                    + "\"contactName\":\"Olena\",\"name\":\"" + name + "\",\"websiteUrl\":\"https://brand.example.com\"}"))
            .andExpect(status().isCreated()).andReturn().getRequest().getSession(false);
    }
}
