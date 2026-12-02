package ua.fulla.catalogimport;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.http.HttpRequest;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;

/**
 * «Фото не відкривається як зображення» (ADR-0017 addendum (3)): the photo check reads the first
 * bytes of an https URL on a public address and nothing else. On the {@link FakeWeb}.
 */
class PhotoCheckTest {

    static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0x10, 'J', 'F', 'I', 'F'};
    static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A};

    private final FakeWeb web = new FakeWeb();
    private final PhotoCheck check = new PhotoCheck(web.client(), web.resolver(), "FULLA-bot/1.0 (+test)");

    @Test
    void imagesAreRecognisedByTheirFirstBytes() {
        web.bytes("https://cdn.example/a.jpg", "image/jpeg", JPEG)
            // The type of the answer doesn't matter, only the bytes.
            .bytes("https://cdn.example/b", "application/octet-stream", PNG)
            .html("https://cdn.example/page.jpg", "<html>not an image</html>");

        assertThat(check.isImage("https://cdn.example/a.jpg")).isTrue();
        assertThat(check.isImage("https://cdn.example/b")).isTrue();
        assertThat(check.isImage("https://cdn.example/page.jpg")).isFalse();
        assertThat(check.isImage("https://cdn.example/missing.jpg")).as("404").isFalse();

        HttpRequest request = web.requests().get(0);
        assertThat(request.headers().firstValue("Range")).contains("bytes=0-63");
        assertThat(request.headers().firstValue("User-Agent")).contains("FULLA-bot/1.0 (+test)");
    }

    @Test
    void signaturesOfEveryAcceptedFormat() {
        assertThat(PhotoCheck.isImageHead(JPEG)).isTrue();
        assertThat(PhotoCheck.isImageHead(PNG)).isTrue();
        assertThat(PhotoCheck.isImageHead("RIFF\0\0\0\0WEBPVP8 ".getBytes(StandardCharsets.ISO_8859_1))).isTrue();
        assertThat(PhotoCheck.isImageHead("GIF89a".getBytes(StandardCharsets.ISO_8859_1))).isTrue();
        assertThat(PhotoCheck.isImageHead("\0\0\0\u001cftypavif".getBytes(StandardCharsets.ISO_8859_1))).isTrue();
        assertThat(PhotoCheck.isImageHead("<svg xmlns=".getBytes(StandardCharsets.ISO_8859_1))).isFalse();
        assertThat(PhotoCheck.isImageHead(new byte[0])).isFalse();
    }

    @Test
    void redirectsAreFollowedAndCheckedAgain() {
        web.redirect("https://cdn.example/short", "https://img.example/full.jpg")
            .bytes("https://img.example/full.jpg", "image/jpeg", JPEG)
            .redirect("https://cdn.example/to-local", "https://intranet.example/x.jpg")
            .dns("intranet.example", "10.0.0.5")
            .bytes("https://intranet.example/x.jpg", "image/jpeg", JPEG);

        assertThat(check.isImage("https://cdn.example/short")).isTrue();
        assertThat(check.isImage("https://cdn.example/to-local")).isFalse();
        assertThat(web.requestedUrls()).doesNotContain("https://intranet.example/x.jpg");
    }

    @Test
    void unsafeUrlsAreNeverRequested() {
        web.dns("metadata.example", "169.254.169.254")
            .dns("mixed.example", "93.184.216.34", "127.0.0.1");

        assertThat(check.isImage("http://cdn.example/a.jpg")).isFalse();
        assertThat(check.isImage("https://cdn.example:8443/a.jpg")).isFalse();
        assertThat(check.isImage("https://user:pass@cdn.example/a.jpg")).isFalse();
        assertThat(check.isImage("https://metadata.example/latest")).isFalse();
        assertThat(check.isImage("https://mixed.example/a.jpg")).isFalse();
        assertThat(check.isImage("not a url")).isFalse();
        assertThat(web.requestedUrls()).isEmpty();
    }
}
