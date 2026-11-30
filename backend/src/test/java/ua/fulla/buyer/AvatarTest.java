package ua.fulla.buyer;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.json.JsonMapper;

/**
 * {@code GET/PUT /api/me/avatar} — «Гардероб їжачка» (ADR-0023, api.md §2.3), on embedded
 * Postgres: the set survives a new session, and AvatarCatalog agrees with the frontend's
 * catalogue through avatarItems.examples.json (R-T17).
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class AvatarTest {

    record Item(String id, String slot) {}

    record SetExample(List<String> itemIds, boolean valid) {}

    record Examples(List<Item> items, List<List<String>> incompatibleSlots, List<SetExample> sets) {}

    static final Examples EXAMPLES = read();

    @Autowired
    MockMvc mvc;

    @Test
    void aNewBuyerWearsNothing() throws Exception {
        mvc.perform(get("/api/me/avatar").session(register("a")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.itemIds.length()").value(0));
    }

    @Test
    void theSetIsSavedAndComesBackAfterANewLogin() throws Exception {
        String login = "buyer-" + UUID.randomUUID() + "@example.com";
        MockHttpSession first = register(login);
        wear(first, List.of("beanie-hat", "scarf"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.itemIds[0]").value("beanie-hat"))
            .andExpect(jsonPath("$.itemIds[1]").value("scarf"));

        // «after a reload»: a new session of the same account reads the saved set
        MockHttpSession second = (MockHttpSession) mvc.perform(post("/api/buyer/login").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Софія\",\"login\":\"" + login + "\",\"password\":\"secret-123\"}"))
            .andExpect(status().isOk())
            .andReturn().getRequest().getSession(false);
        mvc.perform(get("/api/me/avatar").session(second))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.itemIds.length()").value(2))
            .andExpect(jsonPath("$.itemIds[0]").value("beanie-hat"))
            .andExpect(jsonPath("$.itemIds[1]").value("scarf"));

        // the whole set is replaced: a hoodie with the scarf, then nothing at all
        wear(second, List.of("hoodie-frog", "scarf")).andExpect(status().isOk())
            .andExpect(jsonPath("$.itemIds.length()").value(2));
        wear(second, List.of()).andExpect(status().isOk())
            .andExpect(jsonPath("$.itemIds.length()").value(0));
    }

    @Test
    void twoCompatibleIdsAreBothSaved() throws Exception {
        MockHttpSession buyer = register("g");
        wear(buyer, List.of("beanie-hat", "scarf"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.itemIds.length()").value(2));
        wear(buyer, List.of("scarf", "hoodie-bear"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.itemIds.length()").value(2));
        mvc.perform(get("/api/me/avatar").session(buyer))
            .andExpect(jsonPath("$.itemIds[0]").value("scarf"))
            .andExpect(jsonPath("$.itemIds[1]").value("hoodie-bear"));

        // incompatible: 400 and the saved pair stays
        wear(buyer, List.of("hoodie-bear", "scarf", "beanie-hat")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/me/avatar").session(buyer))
            .andExpect(jsonPath("$.itemIds.length()").value(2));
    }

    @Test
    void anUnknownIdIsA400AndNothingChanges() throws Exception {
        MockHttpSession buyer = register("b");
        wear(buyer, List.of("scarf")).andExpect(status().isOk());

        wear(buyer, List.of("crown"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
            .andExpect(jsonPath("$.error.fields.itemIds").value("VALIDATION_FAILED"));

        mvc.perform(get("/api/me/avatar").session(buyer))
            .andExpect(jsonPath("$.itemIds[0]").value("scarf"));
    }

    @Test
    void aHatAndAHoodieOrTwoHoodiesAreA400() throws Exception {
        MockHttpSession buyer = register("c");
        wear(buyer, List.of("beanie-hat", "hoodie-bear"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"));
        wear(buyer, List.of("hoodie-bear", "hoodie-frog"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void everySharedExampleIsJudgedLikeOnTheFrontend() throws Exception {
        MockHttpSession buyer = register("d");
        for (SetExample example : EXAMPLES.sets()) {
            wear(buyer, example.itemIds())
                .andExpect(example.valid() ? status().isOk() : status().isBadRequest());
        }
    }

    @Test
    void theCatalogueMatchesTheFrontendOne() {
        Map<String, String> shared = EXAMPLES.items().stream().collect(Collectors.toMap(Item::id, Item::slot));
        assertThat(AvatarCatalog.SLOTS).isEqualTo(shared);
        assertThat(AvatarCatalog.INCOMPATIBLE_SLOTS)
            .containsExactlyInAnyOrderElementsOf(EXAMPLES.incompatibleSlots().stream().map(Set::copyOf).toList());
    }

    @Test
    void tooManyIdsOrNoListAreA400() throws Exception {
        MockHttpSession buyer = register("e");
        wear(buyer, List.of("scarf", "scarf", "scarf", "scarf", "scarf", "scarf", "scarf", "scarf", "scarf", "scarf", "scarf"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"));
        mvc.perform(put("/api/me/avatar").with(csrf()).session(buyer)
                .contentType(MediaType.APPLICATION_JSON).content("{}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void onlyABuyerSessionWithCsrfMayUseIt() throws Exception {
        mvc.perform(get("/api/me/avatar"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.code").value("UNAUTHENTICATED"));
        mvc.perform(put("/api/me/avatar").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"itemIds\":[]}"))
            .andExpect(status().isUnauthorized());
        // a buyer session without the CSRF token
        mvc.perform(put("/api/me/avatar").session(register("f")).contentType(MediaType.APPLICATION_JSON)
                .content("{\"itemIds\":[]}"))
            .andExpect(status().isForbidden());
    }

    // ---------- helpers ----------

    private ResultActions wear(MockHttpSession buyer, List<String> ids) throws Exception {
        String json = ids.stream().map(id -> "\"" + id + "\"").collect(Collectors.joining(","));
        return mvc.perform(put("/api/me/avatar").with(csrf()).session(buyer)
            .contentType(MediaType.APPLICATION_JSON).content("{\"itemIds\":[" + json + "]}"));
    }

    private MockHttpSession register(String loginOrTag) throws Exception {
        String login = loginOrTag.contains("@") ? loginOrTag : "buyer-" + loginOrTag + "-" + UUID.randomUUID() + "@example.com";
        return (MockHttpSession) mvc.perform(post("/api/buyer/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Софія\",\"login\":\"" + login + "\",\"password\":\"secret-123\"}"))
            .andExpect(status().isCreated())
            .andReturn().getRequest().getSession(false);
    }

    private static Examples read() {
        try {
            String json = Files.readString(
                Path.of("..", "frontend", "src", "shared", "avatar", "avatarItems.examples.json"));
            return JsonMapper.builder().build().readValue(json, Examples.class);
        } catch (java.io.IOException e) {
            throw new java.io.UncheckedIOException(e);
        }
    }
}
