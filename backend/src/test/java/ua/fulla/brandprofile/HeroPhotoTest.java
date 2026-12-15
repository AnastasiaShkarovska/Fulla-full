package ua.fulla.brandprofile;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.hamcrest.Matchers.contains;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** The photo of a brand's slide in the hero carousel: profile field and GET /api/brands. */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class HeroPhotoTest {

    static final String PHOTO = "https://cdn.brand.example.com/hero.jpg";

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Test
    void savedKeptByNullAndClearedByAnEmptyString() throws Exception {
        String name = unique();
        MockHttpSession brand = brand(name);
        mvc.perform(get("/api/brand/profile").session(brand)).andExpect(jsonPath("$.heroPhotoUrl").isEmpty());

        save(brand, name, "\"" + PHOTO + "\"").andExpect(status().isOk())
            .andExpect(jsonPath("$.heroPhotoUrl").value(PHOTO));
        // left out (the consent and feed saves): kept
        save(brand, name, null).andExpect(jsonPath("$.heroPhotoUrl").value(PHOTO));
        mvc.perform(get("/api/brand/profile").session(brand)).andExpect(jsonPath("$.heroPhotoUrl").value(PHOTO));
        // "" clears it
        save(brand, name, "\"\"").andExpect(jsonPath("$.heroPhotoUrl").isEmpty());
    }

    @Test
    void onlyAnHttpsUrlOfAtMost2048Characters() throws Exception {
        String name = unique();
        MockHttpSession brand = brand(name);
        save(brand, name, "\"" + PHOTO + "\"").andExpect(status().isOk());
        String tooLong = "https://cdn.example.com/" + "a".repeat(2048);
        for (String bad : new String[] {"http://cdn.example.com/a.jpg", "javascript:alert(1)", "data:image/png;base64,AA",
                "https://", "not a url", tooLong}) {
            save(brand, name, "\"" + bad + "\"")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("PROFILE_INVALID"))
                .andExpect(jsonPath("$.error.fields.heroPhotoUrl").value("PROFILE_INVALID"));
        }
        // nothing changed by the refused saves
        mvc.perform(get("/api/brand/profile").session(brand)).andExpect(jsonPath("$.heroPhotoUrl").value(PHOTO));
    }

    @Test
    void theBrandListCarriesItOnlyWithConsent() throws Exception {
        String name = unique();
        MockHttpSession brand = brand(name);
        // ADR-0032: the list shows the photo of a WIDE (or PAIR) slide; AUTO shows none.
        save(brand, name, "\"" + PHOTO + "\",\"heroMode\":\"WIDE\"").andExpect(status().isOk());
        publishACard(brand);
        mvc.perform(get("/api/brands"))
            .andExpect(jsonPath("$[?(@.name == '" + name + "')].heroPhotoUrl").value(contains(PHOTO)));

        // Not reachable through the API (publishing needs consent); the gate must hold anyway.
        jdbc.sql("UPDATE brand_profiles SET consent_given_at = NULL, consent_text = NULL WHERE name = :name")
            .param("name", name).update();
        mvc.perform(get("/api/brands"))
            .andExpect(jsonPath("$[?(@.name == '" + name + "')].heroPhotoUrl").value(contains((Object) null)));
    }

    // ---------- helpers ----------

    private static String unique() {
        return "Hero " + UUID.randomUUID().toString().substring(0, 6);
    }

    private ResultActions save(MockHttpSession brand, String name, String heroPhotoJson) throws Exception {
        return mvc.perform(put("/api/brand/profile").with(csrf()).session(brand)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"name\":\"" + name + "\",\"logoImageId\":null,\"logoUrl\":null,\"consentGiven\":true"
                + (heroPhotoJson == null ? "" : ",\"heroPhotoUrl\":" + heroPhotoJson) + "}"));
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
