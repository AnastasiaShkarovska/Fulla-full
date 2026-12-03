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
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;

/**
 * «Зберігаємо…» forever on /account/profile (2026-12-03): «Зберегти» with nothing changed. Over
 * real HTTP (a MockMvc test never reaches Tomcat), exactly as the page sends it: the XSRF-TOKEN
 * cookie copied into X-XSRF-TOKEN, every data field, {@code currentPassword: null}. The answer must
 * come, and be 200 without the current password; an empty phone is no phone.
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class ProfileHttpTest {

    @Value("${local.server.port}")
    int port;

    final CookieManager cookies = new CookieManager();
    final HttpClient http = HttpClient.newBuilder().cookieHandler(cookies)
        .connectTimeout(Duration.ofSeconds(5)).build();

    @Test
    void savingWithoutChangesAnswers200WithoutThePassword() throws Exception {
        String email = register();

        HttpResponse<String> saved = send(withCsrf(request("/api/me/profile"))
            .header("Content-Type", "application/json")
            .method("PATCH", BodyPublishers.ofString("""
                {"name":"Софія","email":"%s","phone":null,"birthDate":null,"currentPassword":null}
                """.formatted(email))));

        assertThat(saved.statusCode()).as(saved.body()).isEqualTo(200);
        assertThat(saved.body()).contains("\"name\":\"Софія\"").contains("\"email\":\"" + email + "\"")
            .contains("\"phone\":null");
    }

    @Test
    void anEmptyPhoneAndAnEmptyDateAreNoneNotAnError() throws Exception {
        String email = register();

        HttpResponse<String> saved = send(withCsrf(request("/api/me/profile"))
            .header("Content-Type", "application/json")
            .method("PATCH", BodyPublishers.ofString("""
                {"name":"Софія","email":"%s","phone":"","birthDate":"","currentPassword":""}
                """.formatted(email))));

        assertThat(saved.statusCode()).as(saved.body()).isEqualTo(200);
        assertThat(saved.body()).contains("\"phone\":null").contains("\"birthDate\":null");
    }

    @Test
    void aChangedEmailStillNeedsTheCurrentPassword() throws Exception {
        register();

        HttpResponse<String> refused = send(withCsrf(request("/api/me/profile"))
            .header("Content-Type", "application/json")
            .method("PATCH", BodyPublishers.ofString("""
                {"name":"Софія","email":"other-%s@example.com","phone":null,"birthDate":null,"currentPassword":null}
                """.formatted(UUID.randomUUID()))));

        assertThat(refused.statusCode()).isEqualTo(400);
        assertThat(refused.body()).contains("\"currentPassword\":\"VALIDATION_FAILED\"");
    }

    private String register() throws Exception {
        send(request("/api/session").GET());
        String email = "profile-" + UUID.randomUUID() + "@example.com";
        HttpResponse<String> registered = send(withCsrf(request("/api/buyer/register"))
            .header("Content-Type", "application/json")
            .POST(BodyPublishers.ofString(
                "{\"name\":\"Софія\",\"login\":\"" + email + "\",\"password\":\"secret-123\"}")));
        assertThat(registered.statusCode()).isEqualTo(201);
        return email;
    }

    private HttpRequest.Builder request(String path) {
        // A hang must fail the test, not stall the build.
        return HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).timeout(Duration.ofSeconds(10));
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
