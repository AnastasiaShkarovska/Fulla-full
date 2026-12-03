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
import org.springframework.jdbc.core.simple.JdbcClient;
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

    record Examples(List<Item> items, List<SetExample> sets) {}

    static final Examples EXAMPLES = read();

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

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
        wear(first, List.of("sunglasses", "wizard-hat"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.itemIds[0]").value("sunglasses"))
            .andExpect(jsonPath("$.itemIds[1]").value("wizard-hat"));

        // «after a reload»: a new session of the same account reads the saved set
        MockHttpSession second = (MockHttpSession) mvc.perform(post("/api/buyer/login").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Софія\",\"login\":\"" + login + "\",\"password\":\"secret-123\"}"))
            .andExpect(status().isOk())
            .andReturn().getRequest().getSession(false);
        mvc.perform(get("/api/me/avatar").session(second))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.itemIds.length()").value(2))
            .andExpect(jsonPath("$.itemIds[0]").value("sunglasses"))
            .andExpect(jsonPath("$.itemIds[1]").value("wizard-hat"));

        // the whole set is replaced: the crown with the glasses, then nothing at all
        wear(second, List.of("crown", "sunglasses")).andExpect(status().isOk())
            .andExpect(jsonPath("$.itemIds.length()").value(2));
        wear(second, List.of()).andExpect(status().isOk())
            .andExpect(jsonPath("$.itemIds.length()").value(0));
    }

    @Test
    void everyNewItemGoesOnAndTheGlassesGoWithAnyHat() throws Exception {
        MockHttpSession buyer = register("g");
        for (String id : List.of("beanie-hat", "bow", "crown", "mushroom-hat", "wizard-hat", "headphones", "cap", "sunglasses",
                "fulla-hedgehog-hoodie", "heart-glasses", "scarf", "coffee", "magic-wand", "fulla-hedgehog-dino",
                "fulla-hedgehog-bear-hoodie")) {
            wear(buyer, List.of(id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.itemIds.length()").value(1))
                .andExpect(jsonPath("$.itemIds[0]").value(id));
        }
        for (String hat : List.of("beanie-hat", "bow", "crown", "mushroom-hat", "wizard-hat", "headphones", "cap")) {
            wear(buyer, List.of("sunglasses", hat))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.itemIds.length()").value(2));
        }
        mvc.perform(get("/api/me/avatar").session(buyer))
            .andExpect(jsonPath("$.itemIds[0]").value("sunglasses"))
            .andExpect(jsonPath("$.itemIds[1]").value("cap"));
        // one item in each of the four overlay slots
        wear(buyer, List.of("scarf", "coffee", "heart-glasses", "crown"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.itemIds.length()").value(4));
        // the coffee and the magic wand are both in the paw: 400
        wear(buyer, List.of("coffee", "magic-wand"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"));
        // two things for the eyes: 400
        wear(buyer, List.of("sunglasses", "heart-glasses"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"));
    }

    @Test
    void oneThingOnTheHeadAtATime() throws Exception {
        MockHttpSession buyer = register("c");
        wear(buyer, List.of("bow", "sunglasses")).andExpect(status().isOk());
        // two things for the head: 400 and the saved pair stays
        wear(buyer, List.of("crown", "bow"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
            .andExpect(jsonPath("$.error.fields.itemIds").value("VALIDATION_FAILED"));
        mvc.perform(get("/api/me/avatar").session(buyer))
            .andExpect(jsonPath("$.itemIds[0]").value("bow"))
            .andExpect(jsonPath("$.itemIds[1]").value("sunglasses"));
        // the crown replaces the bow (the client sends the new set)
        wear(buyer, List.of("crown", "sunglasses"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.itemIds[0]").value("crown"));
    }

    @Test
    void anUnknownIdIsA400AndNothingChanges() throws Exception {
        MockHttpSession buyer = register("b");
        wear(buyer, List.of("sunglasses")).andExpect(status().isOk());

        for (String removed : List.of("hoodie-bear", "hoodie-frog", "tiara")) {
            wear(buyer, List.of(removed))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.itemIds").value("VALIDATION_FAILED"));
        }

        mvc.perform(get("/api/me/avatar").session(buyer))
            .andExpect(jsonPath("$.itemIds.length()").value(1))
            .andExpect(jsonPath("$.itemIds[0]").value("sunglasses"));
    }

    @Test
    void oldIdsStillStoredAreIgnoredOnReadAndDroppedByTheNextSave() throws Exception {
        String login = "buyer-old-" + UUID.randomUUID() + "@example.com";
        MockHttpSession buyer = register(login);
        // saved when the bear and frog hoodies were in the catalogue
        jdbc.sql("UPDATE buyer_accounts SET avatar_items = ARRAY['hoodie-bear', 'hoodie-frog', 'beanie-hat'] WHERE email = :email")
            .param("email", login).update();

        mvc.perform(get("/api/me/avatar").session(buyer))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.itemIds.length()").value(1))
            .andExpect(jsonPath("$.itemIds[0]").value("beanie-hat"));

        // only old IDs: an empty set, no error
        jdbc.sql("UPDATE buyer_accounts SET avatar_items = ARRAY['hoodie-frog', 'hoodie-bear'] WHERE email = :email")
            .param("email", login).update();
        mvc.perform(get("/api/me/avatar").session(buyer))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.itemIds.length()").value(0));

        // the old FULLA hoodie layer (hoodie-fulla, now the look fulla-hedgehog-hoodie) is left
        // out like the other old IDs; the scarf, the heart glasses and the hat are kept
        jdbc.sql("UPDATE buyer_accounts SET avatar_items = ARRAY['hoodie-fulla', 'scarf', 'hoodie-frog', 'heart-glasses', 'wizard-hat'] WHERE email = :email")
            .param("email", login).update();
        mvc.perform(get("/api/me/avatar").session(buyer))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.itemIds.length()").value(3))
            .andExpect(jsonPath("$.itemIds[0]").value("scarf"))
            .andExpect(jsonPath("$.itemIds[1]").value("heart-glasses"))
            .andExpect(jsonPath("$.itemIds[2]").value("wizard-hat"));

        wear(buyer, List.of("crown")).andExpect(status().isOk());
        assertThat(jdbc.sql("SELECT avatar_items FROM buyer_accounts WHERE email = :email")
                .param("email", login)
                .query((rs, rowNum) -> List.of((String[]) rs.getArray("avatar_items").getArray()))
                .single())
            .containsExactly("crown");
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
    void theNewItemsAreSavedAndReadBack() throws Exception {
        MockHttpSession buyer = register("n");
        for (String id : List.of("fulla-hedgehog-hoodie", "heart-glasses", "scarf", "coffee", "magic-wand",
                "fulla-hedgehog-bear-hoodie")) {
            wear(buyer, List.of(id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.itemIds[0]").value(id));
            mvc.perform(get("/api/me/avatar").session(buyer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.itemIds.length()").value(1))
                .andExpect(jsonPath("$.itemIds[0]").value(id));
        }
        // the three together with a hat: one per slot, all kept
        wear(buyer, List.of("scarf", "coffee", "heart-glasses", "cap")).andExpect(status().isOk());
        mvc.perform(get("/api/me/avatar").session(buyer))
            .andExpect(jsonPath("$.itemIds.length()").value(4))
            .andExpect(jsonPath("$.itemIds[2]").value("heart-glasses"));
    }

    @Test
    void theCatalogueMatchesTheFrontendOne() {
        Map<String, String> shared = EXAMPLES.items().stream().collect(Collectors.toMap(Item::id, Item::slot));
        assertThat(AvatarCatalog.SLOTS).isEqualTo(shared);
        assertThat(Set.copyOf(AvatarCatalog.SLOTS.values()))
            .containsExactlyInAnyOrder("look", "neck", "hand", "eyes", "head");
    }

    @Test
    void eachReadyMadeLookIsSavedWith200AndStored() throws Exception {
        String login = "buyer-looks-" + UUID.randomUUID() + "@example.com";
        MockHttpSession buyer = register(login);
        for (String look : List.of("fulla-hedgehog-dino", "fulla-hedgehog-bear-hoodie", "fulla-hedgehog-hoodie",
                "fulla-hedgehog-sneakers")) {
            assertThat(AvatarCatalog.SLOTS).containsEntry(look, AvatarCatalog.LOOK);
            wear(buyer, List.of(look))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.itemIds.length()").value(1))
                .andExpect(jsonPath("$.itemIds[0]").value(look));
            assertThat(jdbc.sql("SELECT avatar_items FROM buyer_accounts WHERE email = :email")
                    .param("email", login)
                    .query((rs, rowNum) -> List.of((String[]) rs.getArray("avatar_items").getArray()))
                    .single())
                .containsExactly(look);
        }
    }

    @Test
    void theSneakersLookIsSavedWith200AndIsThereAfterANewLogin() throws Exception {
        String login = "buyer-sneakers-" + UUID.randomUUID() + "@example.com";
        MockHttpSession buyer = register(login);
        wear(buyer, List.of("crown", "scarf")).andExpect(status().isOk());
        wear(buyer, List.of("fulla-hedgehog-sneakers"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.itemIds.length()").value(1))
            .andExpect(jsonPath("$.itemIds[0]").value("fulla-hedgehog-sneakers"));
        // «after a reload»: a new session of the same account reads the look back
        MockHttpSession again = (MockHttpSession) mvc.perform(post("/api/buyer/login").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Софія\",\"login\":\"" + login + "\",\"password\":\"secret-123\"}"))
            .andExpect(status().isOk())
            .andReturn().getRequest().getSession(false);
        mvc.perform(get("/api/me/avatar").session(again))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.itemIds.length()").value(1))
            .andExpect(jsonPath("$.itemIds[0]").value("fulla-hedgehog-sneakers"));
    }

    @Test
    void everyCatalogueItemIsSavedAndIsThereAfterANewLogin() throws Exception {
        String login = "buyer-every-" + UUID.randomUUID() + "@example.com";
        MockHttpSession buyer = register(login);
        for (String id : AvatarCatalog.SLOTS.keySet()) {
            wear(buyer, List.of(id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.itemIds.length()").value(1))
                .andExpect(jsonPath("$.itemIds[0]").value(id));
            // «after a reload»: a new session of the same account reads the saved item back
            MockHttpSession again = (MockHttpSession) mvc.perform(post("/api/buyer/login").with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"name\":\"Софія\",\"login\":\"" + login + "\",\"password\":\"secret-123\"}"))
                .andExpect(status().isOk())
                .andReturn().getRequest().getSession(false);
            mvc.perform(get("/api/me/avatar").session(again))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.itemIds.length()").value(1))
                .andExpect(jsonPath("$.itemIds[0]").value(id));
        }
    }

    @Test
    void theDinoLookIsSavedAloneAndNothingGoesWithIt() throws Exception {
        MockHttpSession buyer = register("look");
        wear(buyer, List.of("fulla-hedgehog-dino"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.itemIds.length()").value(1))
            .andExpect(jsonPath("$.itemIds[0]").value("fulla-hedgehog-dino"));
        mvc.perform(get("/api/me/avatar").session(buyer))
            .andExpect(jsonPath("$.itemIds.length()").value(1))
            .andExpect(jsonPath("$.itemIds[0]").value("fulla-hedgehog-dino"));
        // a look with the wand, a hat or the hoodie: 400, the saved look stays
        for (String other : List.of("magic-wand", "coffee", "crown", "fulla-hedgehog-hoodie", "fulla-hedgehog-bear-hoodie",
                "fulla-hedgehog-sneakers")) {
            wear(buyer, List.of("fulla-hedgehog-dino", other))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.itemIds").value("VALIDATION_FAILED"));
        }
        mvc.perform(get("/api/me/avatar").session(buyer))
            .andExpect(jsonPath("$.itemIds.length()").value(1))
            .andExpect(jsonPath("$.itemIds[0]").value("fulla-hedgehog-dino"));
        // the wand replaces the look (the page sends the wand alone)
        wear(buyer, List.of("magic-wand"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.itemIds[0]").value("magic-wand"));
    }

    @Test
    void tooManyIdsOrNoListAreA400() throws Exception {
        MockHttpSession buyer = register("e");
        wear(buyer, java.util.Collections.nCopies(11, "sunglasses"))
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

    // ---------- the hedgehog's name ----------

    record NameExample(String input, String saved) {}

    record NameExamples(List<NameExample> valid, List<String> invalid) {}

    static final NameExamples NAMES = readJson("hedgehogName.examples.json", NameExamples.class);

    @Test
    void aNewBuyersHedgehogHasNoName() throws Exception {
        mvc.perform(get("/api/me/avatar").session(register("h1")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.hedgehogName").isEmpty());
    }

    @Test
    void theNameIsSavedTrimmedAndComesBackAfterANewLogin() throws Exception {
        String login = "buyer-" + UUID.randomUUID() + "@example.com";
        MockHttpSession first = register(login);
        wear(first, List.of("crown")).andExpect(status().isOk());
        rename(first, "\"  Фунтик  \"")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.hedgehogName").value("Фунтик"))
            .andExpect(jsonPath("$.itemIds[0]").value("crown"));
        // A new outfit keeps the name.
        wear(first, List.of("bow"))
            .andExpect(jsonPath("$.hedgehogName").value("Фунтик"));

        MockHttpSession second = (MockHttpSession) mvc.perform(post("/api/buyer/login").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Софія\",\"login\":\"" + login + "\",\"password\":\"secret-123\"}"))
            .andExpect(status().isOk())
            .andReturn().getRequest().getSession(false);
        mvc.perform(get("/api/me/avatar").session(second))
            .andExpect(jsonPath("$.hedgehogName").value("Фунтик"))
            .andExpect(jsonPath("$.itemIds[0]").value("bow"));
    }

    @Test
    void anEmptyNameRemovesIt() throws Exception {
        MockHttpSession buyer = register("h2");
        rename(buyer, "\"Колючка\"").andExpect(jsonPath("$.hedgehogName").value("Колючка"));
        rename(buyer, "\"   \"").andExpect(status().isOk()).andExpect(jsonPath("$.hedgehogName").isEmpty());
        rename(buyer, "\"Колючка\"");
        rename(buyer, "null").andExpect(status().isOk()).andExpect(jsonPath("$.hedgehogName").isEmpty());
    }

    @Test
    void everySharedNameExampleIsJudgedLikeOnTheFrontend() throws Exception {
        MockHttpSession buyer = register("h3");
        JsonMapper json = JsonMapper.builder().build();
        for (NameExample example : NAMES.valid()) {
            assertThat(HedgehogName.normalize(example.input())).as(example.input()).isEqualTo(example.saved());
            rename(buyer, json.writeValueAsString(example.input()))
                .andExpect(status().isOk())
                .andExpect(example.saved() == null
                    ? jsonPath("$.hedgehogName").isEmpty()
                    : jsonPath("$.hedgehogName").value(example.saved()));
        }
        rename(buyer, "\"Фунтик\"");
        for (String invalid : NAMES.invalid()) {
            assertThat(HedgehogName.isValid(HedgehogName.normalize(invalid))).as(invalid).isFalse();
            rename(buyer, json.writeValueAsString(invalid))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.hedgehogName").value("VALIDATION_FAILED"));
        }
        // nothing invalid was saved
        mvc.perform(get("/api/me/avatar").session(buyer)).andExpect(jsonPath("$.hedgehogName").value("Фунтик"));
    }

    @Test
    void onlyABuyerSessionWithCsrfMayNameTheHedgehog() throws Exception {
        mvc.perform(put("/api/me/avatar/name").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"hedgehogName\":\"Фунтик\"}"))
            .andExpect(status().isUnauthorized());
        mvc.perform(put("/api/me/avatar/name").session(register("h4")).contentType(MediaType.APPLICATION_JSON)
                .content("{\"hedgehogName\":\"Фунтик\"}"))
            .andExpect(status().isForbidden());
    }

    // ---------- helpers ----------

    private ResultActions rename(MockHttpSession buyer, String jsonValue) throws Exception {
        return mvc.perform(put("/api/me/avatar/name").with(csrf()).session(buyer)
            .contentType(MediaType.APPLICATION_JSON).content("{\"hedgehogName\":" + jsonValue + "}"));
    }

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
        return readJson("avatarItems.examples.json", Examples.class);
    }

    private static <T> T readJson(String file, Class<T> type) {
        try {
            String json = Files.readString(Path.of("..", "frontend", "src", "shared", "avatar", file));
            return JsonMapper.builder().build().readValue(json, type);
        } catch (java.io.IOException e) {
            throw new java.io.UncheckedIOException(e);
        }
    }
}
