package ua.fulla.feed;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import ua.fulla.feed.SearchRepository.Hit;

/**
 * SeasonClothes on the examples shared with the frontend (frontend/src/shared/seasons.examples.json,
 * R-T17: real cards with their composition and description), and the {@code ?season=} filter and
 * facet of the search. The rules and weights are frontend/src/shared/seasonRules.json.
 */
class SeasonClothesTest {

    record CardExample(String name, String brand, String category, String material, String description,
            List<Season> seasons) {}

    record ExamplesFile(List<CardExample> cards) {}

    /** The share of examples the rules must get exactly right (the frontend asserts the same). */
    private static final double MIN_ACCURACY = 0.9;

    /** Maven runs the tests in backend/, so the frontend is one level up. */
    static List<CardExample> examples() {
        try {
            String json = Files.readString(Path.of("..", "frontend", "src", "shared", "seasons.examples.json"));
            return JsonMapper.builder().build().readValue(json, ExamplesFile.class).cards();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static Set<Season> seasonsOf(CardExample card) {
        return SeasonClothes.of(card.category(), card.name(), card.material(), card.description());
    }

    @Test
    void atLeastNinetyPercentOfTheExamplesAreExact() {
        List<CardExample> cards = examples();
        assertThat(cards).hasSizeGreaterThanOrEqualTo(40);
        long exact = cards.stream().filter(card -> seasonsOf(card).equals(EnumSet.copyOf(card.seasons()))).count();
        assertThat((double) exact / cards.size()).as("%d of %d examples exact", exact, cards.size())
            .isGreaterThanOrEqualTo(MIN_ACCURACY);
    }

    /** The exact misses must match the frontend's: a short list printed by shared/seasons.test.ts too. */
    @Test
    void theSameMissesAsTheFrontend() {
        List<String> misses = examples().stream()
            .filter(card -> !seasonsOf(card).equals(EnumSet.copyOf(card.seasons())))
            .map(CardExample::name).toList();
        assertThat(misses).containsExactly("Жіноча сіра сорочка",
            "Bali жіночий комбінезон база довгий рукав Наомі чорний", "Чорний корсет-баска із екошкіри");
    }

    @Test
    void theKnittedBodyAndTheWhiteVyshyvankaAreNotWinter() {
        for (CardExample card : examples()) {
            if (card.name().equals("Боді в'язаний сірий") || card.name().equals("Чоловіча вишиванка біла")) {
                assertThat(seasonsOf(card)).as(card.name()).doesNotContain(Season.WINTER);
            }
        }
        assertThat(SeasonClothes.of("tops", "Боді в'язаний сірий",
            "Матеріал основний: віскоза-60%, поліестер-38%, еластан-2%", null))
            .containsExactlyInAnyOrder(Season.SPRING, Season.SUMMER);
        assertThat(SeasonClothes.of("other", "Чоловіча вишиванка біла", "35% Бавовна, 65% Льон",
            "Сезон: FW23\nMaterial composition: 35% Бавовна, 65% Льон"))
            .containsExactlyInAnyOrder(Season.SPRING, Season.SUMMER, Season.AUTUMN);
    }

    @Test
    void aSummerStopSignKeepsWinterOutUnlessTheBrandSaysWinter() {
        // Insulated wool shorts reach the winter threshold, but shorts are a summer stop sign.
        assertThat(SeasonClothes.score("shorts", "Шорти утеплені вовняні", null, null).points().get(Season.WINTER))
            .isGreaterThanOrEqualTo(SeasonClothes.RULES.threshold());
        assertThat(SeasonClothes.of("shorts", "Шорти утеплені вовняні", null, null)).doesNotContain(Season.WINTER);
        assertThat(SeasonClothes.of("shorts", "Шорти утеплені вовняні", null, "Пора року: Зима"))
            .contains(Season.WINTER);
    }

    @Test
    void theBrandsOwnSeasonIsAlwaysKeptAndACollectionCodeIsOnlyAHint() {
        assertThat(SeasonClothes.of("tops", "Футболка", "100% Бавовна", "Пора року: Осінь"))
            .containsExactlyInAnyOrder(Season.SPRING, Season.SUMMER, Season.AUTUMN);
        assertThat(SeasonClothes.of("tops", "Футболка", "100% Бавовна", "Сезон: FW24"))
            .containsExactlyInAnyOrder(Season.SPRING, Season.SUMMER);
    }

    @Test
    void aCardWithoutSignsGetsTheFallbackNeverWinter() {
        assertThat(SeasonClothes.of("trousers", "Штани прямі"))
            .containsExactlyInAnyOrder(Season.SPRING, Season.SUMMER, Season.AUTUMN);
        assertThat(SeasonClothes.of(null, null, null, null))
            .containsExactlyInAnyOrder(Season.SPRING, Season.SUMMER, Season.AUTUMN);
    }

    @Test
    void wordsMatchAtTheStartOfAWordAndBangEndsTheWord() {
        // «вовн» is wool, never the middle of «бавовна»; «драп!» is the cloth, not «драпірування».
        assertThat(SeasonClothes.wordPattern("вовн").matcher("бавовняна").find()).isFalse();
        assertThat(SeasonClothes.wordPattern("вовн").matcher("вовняна").find()).isTrue();
        assertThat(SeasonClothes.wordPattern("драп!").matcher("з драпіруванням").find()).isFalse();
        assertThat(SeasonClothes.wordPattern("драп!").matcher("пальто з драп").find()).isTrue();
        assertThat(SeasonClothes.wordPattern("довг* рукав").matcher("з довгими рукавами").find()).isTrue();
    }

    @Test
    void paramsInAnyCaseUnknownDropped() {
        assertThat(SearchService.seasons(List.of("winter", "SUMMER", " autumn ", "monsoon", "")))
            .containsExactly(Season.WINTER, Season.SUMMER, Season.AUTUMN);
        assertThat(SearchService.seasons(null)).isEmpty();
    }

    private static Hit hit(String category, String name) {
        return new Hit(UUID.randomUUID(), 1, 1000, null, category, "Brand", null, List.of(), List.of(), name);
    }

    private static SearchService.Filters only(Set<Season> seasons) {
        return new SearchService.Filters(Set.of(), Set.of(), Set.of(), Set.of(), null, null, false, false, seasons);
    }

    @Test
    void severalSeasonsAreOr() {
        Hit puffer = hit("outerwear", "Пуховик");
        Hit dress = hit("dresses", "Сукня");
        Hit trench = hit("jackets", "Тренч");
        Hit trousers = hit("trousers", "Штани");
        List<Hit> hits = List.of(puffer, dress, trench, trousers);

        assertThat(hits.stream().filter(SearchService.passes(only(Set.of(Season.WINTER)))))
            .containsExactly(puffer);
        assertThat(hits.stream().filter(SearchService.passes(only(Set.of(Season.WINTER, Season.SUMMER)))))
            .containsExactly(puffer, dress, trousers);
        assertThat(hits.stream().filter(SearchService.passes(only(Set.of())))).hasSize(4);
    }

    @Test
    void theFacetCountsEverySeasonOverTheOtherFilters() {
        List<Hit> hits = List.of(hit("outerwear", "Пуховик"), hit("dresses", "Сукня"), hit("jackets", "Тренч"),
            hit("trousers", "Штани"));
        // The chosen season does not narrow its own counts.
        SearchService.Facets facets = SearchService.facets(hits, only(Set.of(Season.WINTER)));
        assertThat(facets.seasons()).extracting(SearchService.SeasonFacet::key)
            .containsExactly(Season.WINTER, Season.SPRING, Season.SUMMER, Season.AUTUMN);
        // Пуховик: winter; Тренч: spring, autumn; Сукня and Штани: no signs → spring, summer, autumn.
        assertThat(facets.seasons()).extracting(SearchService.SeasonFacet::count).containsExactly(1, 3, 2, 3);
    }
}
