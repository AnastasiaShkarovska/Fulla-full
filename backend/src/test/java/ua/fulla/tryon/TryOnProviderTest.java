package ua.fulla.tryon;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;

/** The choice of the try-on provider and the demo picture (ADR-0030), without Spring. */
class TryOnProviderTest {

    @Test
    void theProviderIsChosenByConfigurationAndFallsBackToTheDemoWithoutSecrets() {
        TryOnConfig config = new TryOnConfig();
        assertThat(config.tryOnProvider(props("demo", "", "", "hf_x"))).isInstanceOf(DemoTryOnProvider.class);
        assertThat(config.tryOnProvider(props("huggingface", "", "", ""))).isInstanceOf(DemoTryOnProvider.class);
        assertThat(config.tryOnProvider(props("huggingface", "", "", "hf_x")))
            .isInstanceOf(HuggingFaceTryOnProvider.class);
        assertThat(config.tryOnProvider(props(" HuggingFace ", "", "", "hf_x")))
            .isInstanceOf(HuggingFaceTryOnProvider.class);
        assertThat(config.tryOnProvider(props("fal", "https://tryon.example/api", "", "")))
            .isInstanceOf(DemoTryOnProvider.class);
        assertThat(config.tryOnProvider(props("fal", "", "secret", ""))).isInstanceOf(DemoTryOnProvider.class);
        assertThat(config.tryOnProvider(props("fal", "https://tryon.example/api", "secret", "")))
            .isInstanceOf(ExternalTryOnProvider.class);
        assertThat(config.tryOnProvider(props("something-else", "https://tryon.example/api", "secret", "hf_x")))
            .isInstanceOf(DemoTryOnProvider.class);
    }

    @Test
    void theSecretsNeverReachALog() {
        String text = new TryOnProperties("fal", "https://tryon.example/api", "super-secret", "hf_secret",
            Duration.ofSeconds(5)).toString();
        assertThat(text).doesNotContain("super-secret").doesNotContain("hf_secret");
    }

    @Test
    void noSecretIsCommittedInTheConfiguration() throws Exception {
        String yml = Files.readString(Path.of("src/main/resources/application.yml"));
        assertThat(yml).contains("provider: ${FULLA_TRYON_PROVIDER:demo}")
            .contains("api-url: ${FULLA_TRYON_API_URL:}")
            .contains("api-key: ${FULLA_TRYON_API_KEY:}")
            .contains("hf-token: ${HF_TOKEN:}")
            .contains("timeout: 120s");
        assertThat(Files.readString(Path.of("../.env.example"))).contains("\nHF_TOKEN=\n");
        assertThat(Files.readString(Path.of("../.gitignore"))).contains("\n.env\n");
    }

    private static TryOnProperties props(String provider, String apiUrl, String apiKey, String hfToken) {
        return new TryOnProperties(provider, apiUrl, apiKey, hfToken, Duration.ofSeconds(5));
    }

    @Test
    void theDemoPutsBothPhotosSideBySide() throws Exception {
        DemoTryOnProvider demo = new DemoTryOnProvider();
        byte[] person = png(300, 600);
        byte[] garment = png(400, 400);
        TryOnProvider.Result result = demo.tryOn(new TryOnProvider.Person("image/png", person),
            new TryOnProvider.Garment("Сукня", garment, null, GarmentType.FULL, "test garment"));
        assertThat(result.contentType()).isEqualTo("image/png");
        BufferedImage image = ImageIO.read(new ByteArrayInputStream(result.bytes()));
        int panel = DemoTryOnProvider.PANEL_HEIGHT;
        // 300×600 → 400×800, 400×400 → 800×800
        assertThat(image.getWidth()).isEqualTo(400 + 800);
        assertThat(image.getHeight()).isEqualTo(DemoTryOnProvider.BANNER_HEIGHT + panel);
    }

    @Test
    void anExternalProductPhotoIsNeverDownloaded() {
        // Only a URL: the demo draws a plain panel instead of fetching it (A-15).
        TryOnProvider.Result result = new DemoTryOnProvider().tryOn(
            new TryOnProvider.Person("image/webp", new byte[] {'R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'E', 'B', 'P'}),
            new TryOnProvider.Garment("Сукня", null, "https://cdn.example.com/a.jpg", GarmentType.FULL, "test garment"));
        assertThat(result.bytes()).isNotEmpty();
    }

    @Test
    void anExternalServiceThatIsDownFailsClearly() {
        ExternalTryOnProvider external = new ExternalTryOnProvider(
            new TryOnProperties("fal", "http://127.0.0.1:1/try-on", "secret", "", Duration.ofSeconds(2)));
        assertThatThrownBy(() -> external.tryOn(new TryOnProvider.Person("image/png", new byte[] {1}),
            new TryOnProvider.Garment("Сукня", null, "https://cdn.example.com/a.jpg", GarmentType.FULL, "test garment")))
            .isInstanceOf(TryOnProvider.TryOnFailedException.class);
    }

    private static byte[] png(int width, int height) throws Exception {
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), "png", out);
            return out.toByteArray();
        }
    }
}
