package ua.fulla.common;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

/** The text rules of the search (ADR-0025): normalisation, Latin skeleton, synonyms. */
class SearchTextTest {

    @Test
    void caseApostrophesAndLatinAccentsDontMatterButUkrainianLettersStay() {
        assertThat(SearchText.normalize("CHER’17 Мʼята  п'ятниця")).isEqualTo("cher17 мята пятниця");
        assertThat(SearchText.normalize("Mintová Café")).isEqualTo("mintova cafe");
        assertThat(SearchText.normalize("Йога ї є ґ")).isEqualTo("йога ї є ґ");
        assertThat(SearchText.words("сукня, сукня — міді!")).containsExactly("сукня", "міді");
    }

    @Test
    void cyrillicAndLatinSpellingsOfANameMeet() {
        assertThat(SearchText.skeleton("гепур")).isEqualTo(SearchText.skeleton("gepur"));
        assertThat(SearchText.skeleton("гуня")).isEqualTo(SearchText.skeleton("gunia"));
        assertThat(SearchText.skeleton("худі")).isEqualTo(SearchText.skeleton("hudi"));
        assertThat(SearchText.similarity("gunia project", "gunia")).isGreaterThan(0.4);
    }

    @Test
    void synonymsExpandEitherWay() {
        assertThat(SearchSynonyms.expand("толстовка")).contains("худі", "hoodie");
        assertThat(SearchSynonyms.expand("jeans")).contains("джинси");
        assertThat(SearchSynonyms.expand("плаття")).contains("сукня", "dress");
        assertThat(SearchSynonyms.expand("ху")).as("too short to expand").containsExactly("ху");
        assertThat(SearchSynonyms.categoriesFor("сукн")).containsExactly("dresses");
    }

    @Test
    void lexemesAreOnlyLettersAndDigits() {
        assertThat(SearchText.lexemes(List.of("a&b", "|", "сук:*"))).containsExactly("ab", "сук");
    }
}
