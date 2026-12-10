package ua.fulla.tryon;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.Duration;
import java.util.List;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import ua.fulla.tryon.HuggingFaceTryOnProvider.Space;
import ua.fulla.tryon.StubHttpClient.Answer;

/**
 * The free Hugging Face try-on (ADR-0030) against a fake HTTP client: the Gradio queue API as
 * both Spaces answered it on 2026-12-10, the fallback to the second Space, and that the token is
 * sent only as a header and never shows up in an error.
 */
class HuggingFaceTryOnProviderTest {

    static final String TOKEN = "hf_super_secret_token";
    static final String IDM = Space.IDM_VTON.root;
    static final String KOLORS = Space.KOLORS.root;

    @Test
    void uploadsBothPhotosJoinsTheQueueAndReturnsTheSpacesPicture() throws Exception {
        byte[] result = png(20, 30);
        StubHttpClient http = new StubHttpClient()
            .on(IDM + "/upload", Answer.of(200, "[\"/tmp/gradio/abc/person.png\"]"))
            .on(IDM + "/queue/join", Answer.of(200, "{\"event_id\":\"e1\"}"))
            .on(IDM + "/queue/data", Answer.of(200, """
                data: {"msg":"estimation","event_id":"e1","rank":0,"queue_size":3}

                data: {"msg":"heartbeat"}

                data: {"msg":"process_starts","event_id":"e1"}

                data: {"msg":"process_completed","event_id":"e1","success":true,"output":{"data":[\
                {"path":"/tmp/gradio/out/image.png","url":"%s/file=/tmp/gradio/out/image.png"},\
                {"path":"/tmp/gradio/out/mask.png"}]}}

                data: {"msg":"close_stream"}
                """.formatted(IDM)))
            .on(IDM + "/file=", new Answer(200, result));

        TryOnProvider.Result picture = provider(http, Space.IDM_VTON, Space.KOLORS).tryOn(person(),
            new TryOnProvider.Garment("Сорочка льняна", png(10, 10), null, GarmentType.UPPER, "test garment"));

        // The model's picture is put back into the buyer's photo: a JPEG of its own size.
        assertBackInThePersonPhoto(picture);
        assertThat(http.sent).extracting(sent -> sent.uri().getPath())
            .containsExactly("/upload", "/upload", "/queue/join", "/queue/data", "/file=/tmp/gradio/out/image.png");
        // Every request carries the token as a Bearer header.
        assertThat(http.sent).allSatisfy(sent ->
            assertThat(sent.headers().firstValue("Authorization")).hasValue("Bearer " + TOKEN));
        // IDM-VTON: fn_index 2, the editor dict with the person, the garment, the product name, auto-mask.
        String join = http.sent.get(2).bodyText();
        assertThat(join).contains("\"fn_index\":2")
            .contains("\"background\":{\"path\":\"/tmp/gradio/abc/person.png\"")
            // The description, auto-mask on, the Space's blind crop off (we cut 3:4 ourselves), 40 steps, seed 42.
            .contains("\"test garment\",true,false,40,42]");
        assertThat(http.sent.get(0).bodyText()).contains("name=\"files\"; filename=\"person.png\"");
    }

    @Test
    void anExternalProductPhotoIsHandedToTheSpaceNotDownloaded() {
        StubHttpClient http = idmAnswering("data: {\"msg\":\"process_completed\",\"event_id\":\"e1\",\"success\":true,"
            + "\"output\":{\"data\":[{\"path\":\"/tmp/x.png\"}]}}\n");
        http.on(IDM + "/file=", new Answer(200, pngQuietly()));

        provider(http, Space.IDM_VTON).tryOn(person(),
            new TryOnProvider.Garment("Сорочка", null, "https://cdn.example.com/a.jpg", GarmentType.UPPER, "test garment"));

        // Only the person is uploaded; FULLA never calls the brand's CDN (A-15).
        assertThat(http.sent).extracting(sent -> sent.uri().getHost())
            .doesNotContain("cdn.example.com");
        assertThat(http.sent.stream().filter(s -> s.uri().getPath().equals("/upload"))).hasSize(1);
        assertThat(http.sent.stream().filter(s -> s.uri().getPath().equals("/queue/join")).findFirst().orElseThrow()
            .bodyText()).contains("{\"path\":\"https://cdn.example.com/a.jpg\",\"orig_name\":\"garment.jpg\"");
        // The result without a url is fetched from the Space itself.
        assertThat(http.sent.getLast().uri().toString()).isEqualTo(IDM + "/file=/tmp/x.png");
    }

    @Test
    void aBusySpaceFallsBackToTheSecondSpace() throws Exception {
        byte[] result = png(8, 8);
        StubHttpClient http = idmAnswering("data: {\"msg\":\"process_completed\",\"event_id\":\"e1\",\"success\":false,"
            + "\"output\":{\"error\":\"You have exceeded your GPU quota\"}}\n")
            .on(KOLORS + "/upload", Answer.of(200, "[\"/tmp/k.png\"]"))
            .on(KOLORS + "/queue/join", Answer.of(200, "{\"event_id\":\"k1\"}"))
            .on(KOLORS + "/queue/data", Answer.of(200, "data: {\"msg\":\"process_completed\",\"event_id\":\"k1\","
                + "\"success\":true,\"output\":{\"data\":[{\"path\":\"/tmp/r.webp\",\"url\":\"" + KOLORS
                + "/file=/tmp/r.webp\"},0,\"Success\"]}}\n"))
            .on(KOLORS + "/file=", new Answer(200, result));

        TryOnProvider.Result picture = provider(http, Space.IDM_VTON, Space.KOLORS).tryOn(person(), garment());

        assertBackInThePersonPhoto(picture);
        String kolorsJoin = http.sent.stream().filter(s -> s.uri().toString().equals(KOLORS + "/queue/join"))
            .findFirst().orElseThrow().bodyText();
        assertThat(kolorsJoin).contains("\"fn_index\":2").contains(",0,true]");
    }

    @Test
    void aFullQueueOrAnUnreachableSpaceFailsClearlyWithoutTheToken() {
        StubHttpClient http = idmAnswering("data: {\"msg\":\"queue_full\"}\n").unreachable(KOLORS);

        assertThatThrownBy(() -> provider(http, Space.IDM_VTON, Space.KOLORS).tryOn(person(), garment()))
            .isInstanceOf(TryOnProvider.TryOnFailedException.class)
            .hasMessageContaining("queue is full")
            .hasMessageContaining("unreachable")
            .message().doesNotContain(TOKEN);
    }

    @Test
    void anAnswerWithoutAPictureFails() {
        // Kolors answers success with an empty result and its own text when it is overloaded.
        StubHttpClient http = new StubHttpClient()
            .on(KOLORS + "/upload", Answer.of(200, "[\"/tmp/k.png\"]"))
            .on(KOLORS + "/queue/join", Answer.of(200, "{\"event_id\":\"k1\"}"))
            .on(KOLORS + "/queue/data", Answer.of(200, "data: {\"msg\":\"process_completed\",\"event_id\":\"k1\","
                + "\"success\":true,\"output\":{\"data\":[null,0,\"Too many users, please try again later\"]}}\n"));

        assertThatThrownBy(() -> provider(http, Space.KOLORS).tryOn(person(), garment()))
            .isInstanceOf(TryOnProvider.TryOnFailedException.class)
            .hasMessageContaining("Too many users");
    }

    @Test
    void aResultOnAnotherAddressIsNeverFetched() {
        StubHttpClient http = idmAnswering("data: {\"msg\":\"process_completed\",\"event_id\":\"e1\",\"success\":true,"
            + "\"output\":{\"data\":[{\"path\":\"/x.png\",\"url\":\"https://evil.example.com/x.png\"}]}}\n");

        assertThatThrownBy(() -> provider(http, Space.IDM_VTON).tryOn(person(), garment()))
            .isInstanceOf(TryOnProvider.TryOnFailedException.class);
        assertThat(http.sent).extracting(sent -> sent.uri().getHost()).doesNotContain("evil.example.com");
    }

    @Test
    void anAnswerThatIsNotAnImageFails() {
        StubHttpClient http = idmAnswering("data: {\"msg\":\"process_completed\",\"event_id\":\"e1\",\"success\":true,"
            + "\"output\":{\"data\":[{\"path\":\"/tmp/x.png\"}]}}\n")
            .on(IDM + "/file=", Answer.of(200, "<html>not an image</html>"));

        assertThatThrownBy(() -> provider(http, Space.IDM_VTON).tryOn(person(), garment()))
            .isInstanceOf(TryOnProvider.TryOnFailedException.class)
            .hasMessageContaining("did not answer with an image");
    }

    @Test
    void aStreamThatEndsWithoutAResultFails() {
        StubHttpClient http = idmAnswering("data: {\"msg\":\"estimation\",\"event_id\":\"e1\"}\n");

        assertThatThrownBy(() -> provider(http, Space.IDM_VTON).tryOn(person(), garment()))
            .isInstanceOf(TryOnProvider.TryOnFailedException.class)
            .hasMessageContaining("without a result");
    }

    @Test
    void aProductWithoutAnyPhotoIsNotSent() {
        StubHttpClient http = new StubHttpClient();
        assertThatThrownBy(() -> provider(http, Space.IDM_VTON).tryOn(person(),
            new TryOnProvider.Garment("Сорочка", null, null, GarmentType.UPPER, "test garment")))
            .isInstanceOf(TryOnProvider.TryOnFailedException.class);
        assertThat(http.sent).isEmpty();
    }

    @Test
    void eachGarmentTypeGoesOnlyToTheSpacesThatHandleIt() {
        HuggingFaceTryOnProvider provider = provider(new StubHttpClient(), Space.values());
        assertThat(provider.spacesFor(GarmentType.UPPER)).containsExactly(Space.IDM_VTON, Space.KOLORS);
        // IDM-VTON dresses only the top, Kolors has no garment type: neither gets a dress or trousers.
        assertThat(provider.spacesFor(GarmentType.FULL)).containsExactly(Space.LEFFA, Space.OOTDIFFUSION);
        assertThat(provider.spacesFor(GarmentType.LOWER)).containsExactly(Space.LEFFA, Space.OOTDIFFUSION);
        assertThat(provider.spacesFor(null)).isEmpty();
        assertThat(provider.supports(GarmentType.UPPER)).isTrue();
        assertThat(provider.supports(GarmentType.FULL)).isTrue();
        assertThat(provider.supports(GarmentType.LOWER)).isTrue();
        assertThat(provider.supports(null)).isFalse();
        // Without a Space for dresses (e.g. only the upper-body ones configured) a dress is not supported.
        assertThat(provider(new StubHttpClient(), Space.IDM_VTON, Space.KOLORS).supports(GarmentType.FULL)).isFalse();
    }

    @Test
    void aDressGoesToLeffaAsDressesWithTheDressCodeModel() throws Exception {
        String leffa = Space.LEFFA.root + "/gradio_api";
        byte[] result = png(12, 16);
        StubHttpClient http = new StubHttpClient()
            .on(leffa + "/upload", Answer.of(200, "[\"/tmp/gradio/l/f.png\"]"))
            .on(leffa + "/queue/join", Answer.of(200, "{\"event_id\":\"l1\"}"))
            .on(leffa + "/queue/data", Answer.of(200, "data: {\"msg\":\"process_completed\",\"event_id\":\"l1\","
                + "\"success\":true,\"output\":{\"data\":[{\"path\":\"/tmp/gradio/l/out.webp\"},"
                + "{\"path\":\"/tmp/gradio/l/mask.webp\"},{\"path\":\"/tmp/gradio/l/pose.webp\"}]}}\n"))
            .on(leffa + "/file=", new Answer(200, result));

        TryOnProvider.Result picture = provider(http, Space.values()).tryOn(person(),
            new TryOnProvider.Garment("Сукня льняна", png(10, 10), null, GarmentType.FULL, "test garment"));

        assertBackInThePersonPhoto(picture);
        // Never IDM-VTON or Kolors for a dress.
        assertThat(http.sent).extracting(sent -> sent.uri().getHost()).containsOnly("franciszzj-leffa.hf.space");
        String join = http.sent.stream().filter(s -> s.uri().getPath().equals("/gradio_api/queue/join"))
            .findFirst().orElseThrow().bodyText();
        assertThat(join).contains("\"fn_index\":2")
            .contains(",false,30,2.5,42,\"dress_code\",\"dresses\",false]");
        assertThat(http.sent.getLast().uri().toString()).isEqualTo(leffa + "/file=/tmp/gradio/l/out.webp");
    }

    @Test
    void aSkirtFallsBackFromLeffaToOotdiffusionAsLowerBody() throws Exception {
        String leffa = Space.LEFFA.root + "/gradio_api";
        String ootd = Space.OOTDIFFUSION.root + "/gradio_api";
        byte[] result = png(9, 12);
        StubHttpClient http = new StubHttpClient()
            .on(leffa + "/upload", Answer.of(200, "[\"/tmp/l.png\"]"))
            .on(leffa + "/queue/join", Answer.of(200, "{\"event_id\":\"l1\"}"))
            .on(leffa + "/queue/data", Answer.of(200, "data: {\"msg\":\"process_completed\",\"event_id\":\"l1\","
                + "\"success\":false,\"output\":{\"error\":\"ZeroGPU quota exceeded\"}}\n"))
            .on(ootd + "/upload", Answer.of(200, "[\"/tmp/o.png\"]"))
            .on(ootd + "/queue/join", Answer.of(200, "{\"event_id\":\"o1\"}"))
            // A gallery: a list of {image, caption}.
            .on(ootd + "/queue/data", Answer.of(200, "data: {\"msg\":\"process_completed\",\"event_id\":\"o1\","
                + "\"success\":true,\"output\":{\"data\":[[{\"image\":{\"path\":\"/tmp/g/0.webp\",\"url\":\""
                + ootd + "/file=/tmp/g/0.webp\"},\"caption\":null}]]}}\n"))
            .on(ootd + "/file=", new Answer(200, result));

        TryOnProvider.Result picture = provider(http, Space.values()).tryOn(person(),
            new TryOnProvider.Garment("Спідниця", png(10, 10), null, GarmentType.LOWER, "test garment"));

        assertBackInThePersonPhoto(picture);
        String leffaJoin = http.sent.stream().filter(s -> s.uri().toString().equals(leffa + "/queue/join"))
            .findFirst().orElseThrow().bodyText();
        assertThat(leffaJoin).contains("\"dress_code\",\"lower_body\"");
        String ootdJoin = http.sent.stream().filter(s -> s.uri().toString().equals(ootd + "/queue/join"))
            .findFirst().orElseThrow().bodyText();
        assertThat(ootdJoin).contains("\"fn_index\":8").contains("\"Lower-body\",1,20,2,-1]");
    }

    @Test
    void aDressOnOotdiffusionIsSentAsDress() {
        String ootd = Space.OOTDIFFUSION.root + "/gradio_api";
        StubHttpClient http = new StubHttpClient()
            .on(ootd + "/upload", Answer.of(200, "[\"/tmp/o.png\"]"))
            .on(ootd + "/queue/join", Answer.of(200, "{\"event_id\":\"o1\"}"))
            .on(ootd + "/queue/data", Answer.of(200, "data: {\"msg\":\"queue_full\"}\n"));

        assertThatThrownBy(() -> provider(http, Space.OOTDIFFUSION).tryOn(person(),
            new TryOnProvider.Garment("Комбінезон", pngQuietly(), null, GarmentType.FULL, "test garment")))
            .isInstanceOf(TryOnProvider.TryOnFailedException.class);
        assertThat(http.sent.stream().filter(s -> s.uri().toString().equals(ootd + "/queue/join"))
            .findFirst().orElseThrow().bodyText()).contains("\"Dress\",1,20,2,-1]");
    }

    @Test
    void aGarmentWithoutAnyHandlingSpaceIsNeverSent() {
        StubHttpClient http = new StubHttpClient();
        assertThatThrownBy(() -> provider(http, Space.values()).tryOn(person(),
            new TryOnProvider.Garment("Костюм", pngQuietly(), null, null, "test garment")))
            .isInstanceOf(TryOnProvider.TryOnFailedException.class);
        assertThat(http.sent).isEmpty();
    }

    @Test
    void thePersonIsSentAsOurThreeByFourCutAndTheProductTrimmed() throws Exception {
        StubHttpClient http = idmAnswering("data: {\"msg\":\"process_completed\",\"event_id\":\"e1\",\"success\":true,"
            + "\"output\":{\"data\":[{\"path\":\"/tmp/x.png\"}]}}\n");
        http.on(IDM + "/file=", new Answer(200, png(768, 1024)));
        byte[] photo = TryOnImages.png(TryOnImagesTest.person(800, 1200, 400));

        TryOnProvider.Result picture = provider(http, Space.IDM_VTON).tryOn(new TryOnProvider.Person("image/png", photo),
            new TryOnProvider.Garment("Футболка", png(300, 300), null, GarmentType.UPPER,
                "light blue cotton oversized t-shirt"));

        // Both uploads are 768×1024 PNGs.
        for (StubHttpClient.Sent upload : http.sent.stream().filter(s -> s.uri().getPath().equals("/upload")).toList()) {
            BufferedImage sent = TryOnImages.decode(pngPart(upload.body()));
            assertThat(sent.getWidth()).isEqualTo(768);
            assertThat(sent.getHeight()).isEqualTo(1024);
        }
        String join = http.sent.stream().filter(s -> s.uri().getPath().equals("/queue/join")).findFirst().orElseThrow()
            .bodyText();
        assertThat(join).contains("\"light blue cotton oversized t-shirt\",true,false,40,42]");
        // The picture is the buyer's photo in its own size.
        BufferedImage out = TryOnImages.decode(picture.bytes());
        assertThat(out.getWidth()).isEqualTo(800);
        assertThat(out.getHeight()).isEqualTo(1200);
    }

    @Test
    void aPhotoThatCannotBeCutIsLeftToTheSpacesOwnCropAndItsPictureReturnedAsItIs() {
        byte[] result = pngQuietly();
        StubHttpClient http = idmAnswering("data: {\"msg\":\"process_completed\",\"event_id\":\"e1\",\"success\":true,"
            + "\"output\":{\"data\":[{\"path\":\"/tmp/x.png\"}]}}\n");
        http.on(IDM + "/file=", new Answer(200, result));
        byte[] webp = {'R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'E', 'B', 'P'};

        TryOnProvider.Result picture = provider(http, Space.IDM_VTON).tryOn(new TryOnProvider.Person("image/webp", webp),
            garment());

        assertThat(http.sent.stream().filter(s -> s.uri().getPath().equals("/queue/join")).findFirst().orElseThrow()
            .bodyText()).contains("\"test garment\",true,true,40,42]");
        assertThat(picture.bytes()).isEqualTo(result);
    }

    // ---------- helpers ----------

    /** The file of a one-file multipart body. */
    private static byte[] pngPart(byte[] multipart) {
        String text = new String(multipart, java.nio.charset.StandardCharsets.ISO_8859_1);
        int start = text.indexOf("\r\n\r\n") + 4;
        int end = text.lastIndexOf("\r\n--");
        return java.util.Arrays.copyOfRange(multipart, start, end);
    }

    private static void assertBackInThePersonPhoto(TryOnProvider.Result picture) {
        assertThat(picture.contentType()).isEqualTo("image/jpeg");
        BufferedImage image = TryOnImages.decode(picture.bytes());
        assertThat(image).isNotNull();
        assertThat(image.getWidth()).isEqualTo(4);
        assertThat(image.getHeight()).isEqualTo(4);
    }

    private static StubHttpClient idmAnswering(String events) {
        return new StubHttpClient()
            .on(IDM + "/upload", Answer.of(200, "[\"/tmp/gradio/abc/f.png\"]"))
            .on(IDM + "/queue/join", Answer.of(200, "{\"event_id\":\"e1\"}"))
            .on(IDM + "/queue/data", Answer.of(200, events));
    }

    private static HuggingFaceTryOnProvider provider(StubHttpClient http, Space... spaces) {
        return new HuggingFaceTryOnProvider(
            new TryOnProperties("huggingface", "", "", TOKEN, Duration.ofSeconds(120)), http, List.of(spaces));
    }

    private static TryOnProvider.Person person() {
        return new TryOnProvider.Person("image/png", pngQuietly());
    }

    private static TryOnProvider.Garment garment() {
        return new TryOnProvider.Garment("Сорочка", pngQuietly(), null, GarmentType.UPPER, "test garment");
    }

    private static byte[] pngQuietly() {
        try {
            return png(4, 4);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static byte[] png(int width, int height) throws Exception {
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), "png", out);
            return out.toByteArray();
        }
    }
}
