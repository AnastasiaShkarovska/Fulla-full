package ua.fulla.tryon;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;

/**
 * The consent stored with a try-on photo is the text the page shows (ADR-0030): the same words
 * in PlusService and in frontend/src/shared/messages.uk.ts.
 */
class ConsentTextFrontendTest {

    @Test
    void theStoredConsentIsTheTextThePageShows() throws Exception {
        String messages = Files.readString(Path.of("..", "frontend", "src", "shared", "messages.uk.ts"));
        assertThat(messages).contains("\"" + PlusService.PHOTO_CONSENT_TEXT + "\"");
    }
}
