package ua.fulla.products;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

/** The 'n:' model key of a card: its name without the word of its one colour (colour switching). */
class ModelKeysTest {

    @Test
    void theNameWithoutItsColourWordInAnyEnding() {
        assertThat(ModelKeys.nameKey("Жіноча бавовняна футболка чорна", List.of("чорний")))
            .isEqualTo("n:жіноча бавовняна футболка");
        assertThat(ModelKeys.nameKey("Жіноча бавовняна футболка біла", List.of("білий")))
            .isEqualTo("n:жіноча бавовняна футболка");
        assertThat(ModelKeys.nameKey("Худі темно-сіре oversize", List.of("темно-сірий")))
            .isEqualTo("n:худі oversize");
        assertThat(ModelKeys.nameKey("Сукня «Золотава»", List.of("золотий"))).isEqualTo("n:сукня");
        assertThat(ModelKeys.nameKey("Сорочка, синя", List.of("синій"))).isEqualTo("n:сорочка");
    }

    @Test
    void noKeyWithoutExactlyOneColourNamedInTheName() {
        assertThat(ModelKeys.nameKey("Сукня міді", List.of("чорний"))).as("the name has no colour").isNull();
        assertThat(ModelKeys.nameKey("Футболка чорна", List.of("чорний", "білий"))).as("two colours").isNull();
        assertThat(ModelKeys.nameKey("Футболка чорна", List.of())).isNull();
        assertThat(ModelKeys.nameKey("Чорна", List.of("чорний"))).as("nothing left").isNull();
        // «чорнильний» is not «чорний»: too long a tail after the stem.
        assertThat(ModelKeys.nameKey("Сукня чорнильнувата", List.of("чорний"))).isNull();
    }

    @Test
    void storedColoursAreReadFromTheirJson() {
        assertThat(ModelKeys.nameKey("Футболка жовта", "[{\"name\":\"жовтий\",\"hex\":\"#F2C94C\"}]"))
            .isEqualTo("n:футболка");
        assertThat(ModelKeys.nameKey("Футболка жовта", (String) null)).isNull();
        assertThat(ModelKeys.nameKey("Футболка жовта", "not json")).isNull();
    }

    @Test
    void aGroupKeyNamesTheSourceProduct() {
        assertThat(ModelKeys.group("244-040-0166")).isEqualTo("g:244-040-0166");
        assertThat(ModelKeys.group("x".repeat(300))).isNull();
    }
}
