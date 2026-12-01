package ua.fulla.feed;

import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;

/** The public swipe feed and catalogue (US-08.1, US-08.2), page by page (api.md §2.2 «Feed pages»). */
@Service
class FeedService {

    static final int DEFAULT_LIMIT = 300;
    static final int MAX_LIMIT = 1000;

    /** One page: its cards, the cursor of the next one (null = last page) and all Published cards. */
    record FeedPage(List<FeedCard> items, String nextCursor, int total) {}

    private final FeedRepository repository;

    FeedService(FeedRepository repository) {
        this.repository = repository;
    }

    /** {@code limit} null = 300; {@code cursor} null = the first page. 400 for anything else invalid. */
    FeedPage page(Integer limit, String cursor) {
        int size = limit == null ? DEFAULT_LIMIT : limit;
        if (size < 1 || size > MAX_LIMIT) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, "limit must be 1…" + MAX_LIMIT);
        }
        FeedCursor after = null;
        if (cursor != null && !cursor.isEmpty()) {
            after = FeedCursor.decode(cursor).orElseThrow(() ->
                new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, "Unknown cursor"));
        }
        FeedRepository.Page page = repository.page(after, size);
        return new FeedPage(page.items(), page.next() == null ? null : page.next().encode(), repository.countPublished());
    }
}
