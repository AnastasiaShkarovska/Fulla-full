package ua.fulla.feed;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * The keyset of a card in the feed order (api.md §2.2 «Feed pages»): its round, the hash of its
 * brand and its ID. Sent to the client as an opaque {@code nextCursor} (URL-safe Base64 of
 * {@code round:hash:id}); the client sends it back as {@code ?cursor=}.
 */
record FeedCursor(long round, String brandHash, UUID id) {

    private static final Pattern DECODED = Pattern.compile("^(\\d{1,10}):([0-9a-f]{32}):([0-9a-f-]{36})$");

    String encode() {
        String plain = round + ":" + brandHash + ":" + id;
        return Base64.getUrlEncoder().withoutPadding().encodeToString(plain.getBytes(StandardCharsets.UTF_8));
    }

    /** Empty for anything this server did not give out. */
    static Optional<FeedCursor> decode(String cursor) {
        if (cursor == null || cursor.length() > 200) {
            return Optional.empty();
        }
        try {
            String plain = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8);
            var match = DECODED.matcher(plain);
            if (!match.matches()) {
                return Optional.empty();
            }
            return Optional.of(new FeedCursor(Long.parseLong(match.group(1)), match.group(2), UUID.fromString(match.group(3))));
        } catch (IllegalArgumentException e) {
            return Optional.empty();
        }
    }
}
