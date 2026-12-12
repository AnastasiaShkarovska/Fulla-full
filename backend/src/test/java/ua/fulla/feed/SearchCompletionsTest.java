package ua.fulla.feed;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

/** The completions of {@code GET /api/search/suggest}: «Варіанти запиту» under the header field. */
class SearchCompletionsTest {

    @Test
    void theTypedWordAndTheNextOneInLowerCaseEachOnce() {
        assertThat(SearchService.completions("беж", List.of("Тренч бежевий подовжений", "Бежевий тренч",
            "Бежевий тренч", "Сукня чорна")))
            .containsExactly("бежевий подовжений", "бежевий тренч");
    }

    @Test
    void severalTypedWordsMustBeInARowTheLastOneAsAPrefix() {
        assertThat(SearchService.completions("бежевий тр", List.of("Бежевий тренч оверсайз", "Тренч бежевий",
            "Бежевий светр")))
            .containsExactly("бежевий тренч оверсайз");
    }

    @Test
    void atMostFiveAndNoTrailingPunctuation() {
        List<String> names = List.of("Сукня А,", "Сукня Б", "Сукня В", "Сукня Г", "Сукня Д", "Сукня Е");
        List<String> completions = SearchService.completions("сук", names);
        assertThat(completions).hasSize(SearchService.MAX_QUERY_SUGGESTIONS).first().isEqualTo("сукня а");
    }
}
