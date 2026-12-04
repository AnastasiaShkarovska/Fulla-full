package ua.fulla.feed;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import ua.fulla.feed.SearchRepository.Hit;

/** {@code sort=random}: one order per seed, by md5(seed:id). No database. */
class SearchRandomOrderTest {

    private static final List<Hit> HITS = IntStream.range(0, 40)
        .mapToObj(i -> new Hit(UUID.nameUUIDFromBytes(("card-" + i).getBytes()), 1.0, 1000 + i,
            Instant.parse("2026-12-01T00:00:00Z").plusSeconds(i), "dresses", "Gepur", null, List.of(), List.of(), "Сукня " + i))
        .toList();

    private static List<UUID> order(long seed, List<Hit> hits) {
        List<Hit> sorted = new ArrayList<>(hits);
        sorted.sort(SearchService.randomOrder(seed));
        return sorted.stream().map(Hit::id).toList();
    }

    @Test
    void theSameSeedAlwaysGivesTheSameOrderWhateverTheInputOrder() {
        List<Hit> reversed = new ArrayList<>(HITS);
        java.util.Collections.reverse(reversed);
        assertThat(order(12345, reversed)).isEqualTo(order(12345, HITS));
        assertThat(order(12345, HITS)).containsExactlyInAnyOrderElementsOf(HITS.stream().map(Hit::id).toList());
    }

    @Test
    void anotherSeedGivesAnotherOrderNotThePriceOrNewestOne() {
        List<UUID> byPrice = HITS.stream().map(Hit::id).toList();
        assertThat(order(1, HITS)).isNotEqualTo(order(2, HITS)).isNotEqualTo(byPrice);
        assertThat(order(0, HITS)).isNotEqualTo(order(SearchService.MAX_SEED, HITS));
    }
}
