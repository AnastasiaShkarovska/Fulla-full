package ua.fulla.brandprofile;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import ua.fulla.common.CityDirectory;

/** Store cities of a brand (data-model.md §2.7): profile, feed and /api/brands. */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class StoreCitiesTest {

    @Autowired
    MockMvc mvc;

    @Test
    void theDirectoryIsOnTheClasspath() {
        assertThat(CityDirectory.size()).isGreaterThan(100);
        assertThat(CityDirectory.isCity("lviv")).isTrue();
        assertThat(CityDirectory.isCity("lvivska")).as("a region is not a city").isFalse();
    }

    @Test
    void savedCitiesAreReadBackInDirectoryOrderWithoutRepeats() throws Exception {
        MockHttpSession brand = brand();
        mvc.perform(get("/api/brand/profile").session(brand))
            .andExpect(jsonPath("$.storeCities", empty()));

        save(brand, "[\"lviv\",\"kyiv\",\"lviv\"]").andExpect(status().isOk())
            // m. Kyiv is the first region of the directory
            .andExpect(jsonPath("$.storeCities", contains("kyiv", "lviv")));
        mvc.perform(get("/api/brand/profile").session(brand))
            .andExpect(jsonPath("$.storeCities", contains("kyiv", "lviv")));

        // null keeps them (the consent and feed saves don't send the field)
        save(brand, null).andExpect(jsonPath("$.storeCities", contains("kyiv", "lviv")));
        // replacing: Kyiv goes, Odesa comes
        save(brand, "[\"lviv\",\"odesa\"]").andExpect(jsonPath("$.storeCities", contains("lviv", "odesa")));
        // [] = online only
        save(brand, "[]").andExpect(jsonPath("$.storeCities", empty()));
    }

    @Test
    void unknownKeyOrMoreThan30AreValidationFailed() throws Exception {
        MockHttpSession brand = brand();
        save(brand, "[\"lviv\"]").andExpect(status().isOk());
        for (String body : new String[] {"[\"lviv\",\"atlantis\"]", "[\"Lviv\"]", "[\"lvivska\"]", "[null]"}) {
            save(brand, body)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.storeCities").value("VALIDATION_FAILED"));
        }
        String many = IntStream.range(0, 31).mapToObj(i -> "\"" + cityKey(i) + "\"")
            .collect(Collectors.joining(",", "[", "]"));
        save(brand, many).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.storeCities").value("VALIDATION_FAILED"));
        // nothing was saved by the refused requests
        mvc.perform(get("/api/brand/profile").session(brand))
            .andExpect(jsonPath("$.storeCities", contains("lviv")));
    }

    @Test
    void theFeedAndTheBrandListCarryTheStoreCities() throws Exception {
        String name = "Cities " + UUID.randomUUID().toString().substring(0, 6);
        MockHttpSession brand = brand(name);
        save(brand, name, "[\"lviv\",\"drohobych\"]").andExpect(status().isOk());
        String body = mvc.perform(post("/api/brand/products").with(csrf()).session(brand)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Сукня\",\"priceUah\":2400,\"photoImageId\":null,"
                    + "\"photoUrl\":\"https://cdn.example.com/x.jpg\",\"productUrl\":\"https://brand.example.com/x\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(body, "$.id");
        mvc.perform(post("/api/brand/products/" + id + "/publish").with(csrf()).session(brand))
            .andExpect(status().isOk());

        mvc.perform(get("/api/feed?limit=1000"))
            .andExpect(jsonPath("$.items[?(@.id == '" + id + "')].brandStoreCities[0]").value(contains("lviv")))
            .andExpect(jsonPath("$.items[?(@.id == '" + id + "')].brandStoreCities[1]").value(contains("drohobych")));
        mvc.perform(get("/api/brands"))
            .andExpect(jsonPath("$[?(@.name == '" + name + "')].storeCities[0]").value(contains("lviv")));
    }

    // ---------- helpers ----------

    private static String cityKey(int i) {
        return new java.util.ArrayList<>(java.util.List.of(
            "kyiv", "vinnytsia", "zhmerynka", "koziatyn", "khmilnyk", "lutsk", "kovel", "novovolynsk", "volodymyr",
            "dnipro", "kryvyi-rih", "nikopol", "pavlohrad", "kramatorsk", "sloviansk", "pokrovsk", "zhytomyr",
            "berdychiv", "korosten", "zviahel", "uzhhorod", "mukachevo", "khust", "berehove", "zaporizhzhia",
            "melitopol", "berdiansk", "enerhodar", "kalush", "kolomyia", "nadvirna", "yaremche")).get(i);
    }

    private ResultActions save(MockHttpSession brand, String storeCities) throws Exception {
        return save(brand, "Test Brand", storeCities);
    }

    private ResultActions save(MockHttpSession brand, String name, String storeCities) throws Exception {
        return mvc.perform(put("/api/brand/profile").with(csrf()).session(brand)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"name\":\"" + name + "\",\"logoImageId\":null,\"logoUrl\":null,\"consentGiven\":true"
                + (storeCities == null ? "" : ",\"storeCities\":" + storeCities) + "}"));
    }

    private MockHttpSession brand() throws Exception {
        return brand("Test Brand");
    }

    private MockHttpSession brand(String name) throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/brand/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"brand-" + UUID.randomUUID() + "@example.com\",\"password\":\"secret-123\","
                    + "\"contactName\":\"Olena\",\"name\":\"" + name + "\",\"websiteUrl\":\"https://brand.example.com\"}"))
            .andExpect(status().isCreated()).andReturn().getRequest().getSession(false);
    }
}
