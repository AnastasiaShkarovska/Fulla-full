package ua.fulla.buyer;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;

import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.net.CookieManager;
import java.net.HttpCookie;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * «Не вдалося зберегти вбрання» on every click (2026-11-30): the save of /account/hedgehog over
 * real HTTP, exactly as the page sends it — XSRF-TOKEN cookie copied into X-XSRF-TOKEN
 * (api/client.ts), body {@code {"itemIds":[…]}} (useAvatarItems.putAvatarItems). The cause then
 * was a dev backend started before this endpoint and its migration existed: the page got
 * {@code 404 NOT_FOUND}. Here the whole chain must answer 200 and store the set in the column of
 * V20261208_1200.
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class AvatarHttpTest {

    @Value("${local.server.port}")
    int port;

    @Autowired
    JdbcClient jdbc;

    final CookieManager cookies = new CookieManager();
    final HttpClient http = HttpClient.newBuilder().cookieHandler(cookies).build();

    @Test
    void thePageSaveIsAcceptedAndStored() throws Exception {
        // The column of the wardrobe migration exists (Flyway ran V20261208_1200).
        assertThat(jdbc.sql("""
                SELECT count(*) FROM information_schema.columns
                WHERE table_name = 'buyer_accounts' AND column_name = 'avatar_items'
                """).query(Long.class).single()).isEqualTo(1);

        send(request("/api/session").GET());
        String email = "wardrobe-" + UUID.randomUUID() + "@example.com";
        HttpResponse<String> registered = send(withCsrf(request("/api/buyer/register"))
            .header("Content-Type", "application/json")
            .POST(BodyPublishers.ofString(
                "{\"name\":\"Софія\",\"login\":\"" + email + "\",\"password\":\"secret-123\"}")));
        assertThat(registered.statusCode()).isEqualTo(201);

        HttpResponse<String> saved = send(withCsrf(request("/api/me/avatar"))
            .header("Content-Type", "application/json")
            .PUT(BodyPublishers.ofString("{\"itemIds\":[\"sunglasses\",\"beanie-hat\"]}")));
        assertThat(saved.statusCode()).as(saved.body()).isEqualTo(200);
        assertThat(saved.body()).contains("\"sunglasses\"").contains("\"beanie-hat\"");

        HttpResponse<String> read = send(request("/api/me/avatar").GET());
        assertThat(read.statusCode()).isEqualTo(200);
        assertThat(read.body()).contains("\"sunglasses\"").contains("\"beanie-hat\"");
        assertThat(jdbc.sql("SELECT array_length(avatar_items, 1) FROM buyer_accounts WHERE email = :email")
            .param("email", email).query(Integer.class).single()).isEqualTo(2);
    }

    private HttpRequest.Builder request(String path) {
        return HttpRequest.newBuilder(URI.create("http://localhost:" + port + path));
    }

    /** What frontend/src/api/client.ts does: copy the XSRF-TOKEN cookie into the header. */
    private HttpRequest.Builder withCsrf(HttpRequest.Builder builder) {
        String token = cookies.getCookieStore().getCookies().stream()
            .filter(c -> c.getName().equals("XSRF-TOKEN"))
            .map(HttpCookie::getValue)
            .findFirst().orElseThrow();
        return builder.header("X-XSRF-TOKEN", token);
    }

    private HttpResponse<String> send(HttpRequest.Builder builder) throws Exception {
        return http.send(builder.build(), BodyHandlers.ofString());
    }
}
