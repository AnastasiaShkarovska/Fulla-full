package ua.fulla.catalogimport;

/**
 * The {@code ETag} / {@code Last-Modified} of a brand's feed (ADR-0017, addendum 2026-12-02 (4)):
 * read from a {@code 200} answer, sent back as {@code If-None-Match} / {@code If-Modified-Since}.
 * Either may be null (a server that sends neither is read in full every time, as before).
 */
record FeedValidators(String etag, String lastModified) {

    static final FeedValidators NONE = new FeedValidators(null, null);

    /** Too long to store (the columns are 300 / 100 characters): not kept, as if not sent. */
    FeedValidators {
        etag = etag == null || etag.isBlank() || etag.length() > 300 ? null : etag;
        lastModified = lastModified == null || lastModified.isBlank() || lastModified.length() > 100
            ? null : lastModified;
    }
}
