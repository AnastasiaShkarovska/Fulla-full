package ua.fulla.feed;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import ua.fulla.products.ProductGender;

/** The rules of «Доповни образ» (CompleteTheLook), without a database. */
class CompleteTheLookTest {

    private static int counter;

    private static CompleteTheLook.Item item(String name, String category, String color, int price, String brand) {
        return item(name, category, color, price, brand, null, true);
    }

    private static CompleteTheLook.Item item(String name, String category, String color, int price, String brand,
            String model, boolean inStock) {
        UUID id = UUID.nameUUIDFromBytes(("item-" + counter++ + name).getBytes());
        return new CompleteTheLook.Item(id, name, category, price, brand, model,
            color == null ? List.of() : List.of(new FeedCard.Color(color, null)),
            List.of(new FeedCard.Size("M", inStock, null)));
    }

    private static List<String> names(List<UUID> ids, List<CompleteTheLook.Item> all) {
        return ids.stream().map(id -> all.stream().filter(i -> i.id().equals(id)).findFirst().orElseThrow().name())
            .toList();
    }

    @Test
    void aBottomGetsTopsATopGetsBottoms() {
        CompleteTheLook.Item jeans = item("Джинси", "trousers", "синій", 2000, "A");
        CompleteTheLook.Item shirt = item("Сорочка", "shirts", "білий", 1500, "B");
        CompleteTheLook.Item jacket = item("Жакет", "jackets", "чорний", 3000, "C");
        CompleteTheLook.Item skirt = item("Спідниця", "skirts", "чорний", 1800, "D");
        CompleteTheLook.Item dress = item("Сукня", "dresses", "чорний", 2500, "E");
        List<CompleteTheLook.Item> all = List.of(jeans, shirt, jacket, skirt, dress);

        assertThat(names(CompleteTheLook.pick(jeans, all), all)).containsExactlyInAnyOrder("Сорочка", "Жакет");
        assertThat(names(CompleteTheLook.pick(shirt, all), all)).containsExactlyInAnyOrder("Джинси", "Спідниця");
    }

    @Test
    void aDressGetsALayerOverIt() {
        CompleteTheLook.Item dress = item("Сукня", "dresses", "чорний", 2500, "A");
        CompleteTheLook.Item trench = item("Тренч", "outerwear", "бежевий", 4000, "B");
        CompleteTheLook.Item jacket = item("Жакет", "jackets", "сірий", 3000, "C");
        CompleteTheLook.Item cardigan = item("Кардиган оверсайз", "knitwear", "молочний", 2000, "D");
        CompleteTheLook.Item sweater = item("Светр", "knitwear", "сірий", 2000, "E");
        CompleteTheLook.Item top = item("Топ", "tops", "білий", 900, "F");
        CompleteTheLook.Item trousers = item("Штани", "trousers", "чорний", 2000, "G");
        List<CompleteTheLook.Item> all = List.of(dress, trench, jacket, cardigan, sweater, top, trousers);

        assertThat(names(CompleteTheLook.pick(dress, all), all))
            .containsExactlyInAnyOrder("Тренч", "Жакет", "Кардиган оверсайз");
    }

    @Test
    void nothingForSuitsHomewearOrOther() {
        CompleteTheLook.Item suit = item("Костюм", "suits", "чорний", 5000, "A");
        CompleteTheLook.Item top = item("Топ", "tops", "білий", 900, "B");
        assertThat(CompleteTheLook.pick(suit, List.of(suit, top))).isEmpty();
        assertThat(CompleteTheLook.categoriesFor(null)).isEmpty();
    }

    @Test
    void aBrightCardGetsOnlyNeutralColours() {
        CompleteTheLook.Item skirt = item("Спідниця", "skirts", "червоний", 2000, "A");
        List<CompleteTheLook.Item> all = List.of(skirt,
            item("Футболка біла", "tops", "білий", 900, "B"),
            item("Сорочка темно-синя", "shirts", "темно-синій", 1500, "C"),
            item("Топ жовтий", "tops", "жовтий", 900, "D"),
            item("Светр зелений", "knitwear", "зелений", 1500, "E"),
            item("Топ без кольору", "tops", null, 900, "F"));

        assertThat(names(CompleteTheLook.pick(skirt, all), all))
            .containsExactlyInAnyOrder("Футболка біла", "Сорочка темно-синя");
    }

    @Test
    void aNeutralCardGetsNeutralOnesAndAtMostTwoAccents() {
        CompleteTheLook.Item trousers = item("Штани", "trousers", "чорний", 2000, "A");
        List<CompleteTheLook.Item> all = List.of(trousers,
            item("Топ білий", "tops", "білий", 900, "B"),
            item("Сорочка бежева", "shirts", "бежевий", 1500, "C"),
            item("Топ жовтий", "tops", "жовтий", 900, "D"),
            item("Светр зелений", "knitwear", "зелений", 1500, "E"),
            item("Сорочка рожева", "shirts", "рожевий", 1500, "F"));

        List<String> picked = names(CompleteTheLook.pick(trousers, all), all);
        assertThat(picked).contains("Топ білий", "Сорочка бежева").hasSize(4);
        assertThat(picked).filteredOn(n -> List.of("Топ жовтий", "Светр зелений", "Сорочка рожева").contains(n))
            .hasSize(2);
    }

    @Test
    void atMostTwoOfOneBrandAndOneColourPerModel() {
        CompleteTheLook.Item skirt = item("Спідниця", "skirts", "чорний", 2000, "X");
        List<CompleteTheLook.Item> all = new ArrayList<>(List.of(skirt));
        for (int i = 0; i < 5; i++) {
            all.add(item("Топ A" + i, "tops", "білий", 900, "A"));
        }
        all.add(item("Футболка чорна", "tops", "чорний", 900, "B", "b|m1", true));
        all.add(item("Футболка біла", "tops", "білий", 900, "B", "b|m1", true));
        all.add(item("Сорочка C", "shirts", "сірий", 1500, "C"));

        List<String> picked = names(CompleteTheLook.pick(skirt, all), all);
        assertThat(picked).filteredOn(n -> n.startsWith("Топ A")).hasSize(2);
        assertThat(picked).filteredOn(n -> n.startsWith("Футболка")).hasSize(1);
        assertThat(picked).contains("Сорочка C").hasSize(4);
    }

    @Test
    void sameBrandFirstThenSimilarPriceSoldOutAndOwnModelNever() {
        CompleteTheLook.Item jeans = item("Джинси", "trousers", "синій", 2000, "Own", "own|j", true);
        CompleteTheLook.Item ownTop = item("Топ свого бренду", "tops", "білий", 9000, "Own");
        CompleteTheLook.Item nearPrice = item("Сорочка за схожу ціну", "shirts", "білий", 2900, "B");
        CompleteTheLook.Item farPrice = item("Сорочка дорога", "shirts", "білий", 3100, "C");
        CompleteTheLook.Item soldOut = item("Топ розпроданий", "tops", "білий", 2000, "D", null, false);
        CompleteTheLook.Item ownModel = item("Джинси сірі", "tops", "сірий", 2000, "E", "own|j", true);
        List<CompleteTheLook.Item> all = List.of(jeans, farPrice, nearPrice, ownTop, soldOut, ownModel);

        assertThat(names(CompleteTheLook.pick(jeans, all), all))
            .containsExactly("Топ свого бренду", "Сорочка за схожу ціну", "Сорочка дорога");
    }

    @Test
    void theSameOrderEveryTimeForOneCardAtMostSix() {
        CompleteTheLook.Item skirt = item("Спідниця", "skirts", "чорний", 2000, "X");
        List<CompleteTheLook.Item> all = new ArrayList<>(List.of(skirt));
        for (int i = 0; i < 20; i++) {
            all.add(item("Топ " + i, "tops", "білий", 2000, "B" + i));
        }
        List<UUID> first = CompleteTheLook.pick(skirt, all);
        List<CompleteTheLook.Item> shuffled = new ArrayList<>(all);
        java.util.Collections.reverse(shuffled);

        assertThat(first).hasSize(CompleteTheLook.LIMIT);
        assertThat(CompleteTheLook.pick(skirt, shuffled)).isEqualTo(first);
    }

    @Test
    void aUnisexThingTakesTheSectionOfItsNameOrOfTheBuyer() {
        assertThat(CompleteTheLook.sectionOf(ProductGender.WOMEN, "Топ", ProductGender.MEN))
            .isEqualTo(ProductGender.WOMEN);
        assertThat(CompleteTheLook.sectionOf(ProductGender.UNISEX, "Штани чоловічі", ProductGender.WOMEN))
            .isEqualTo(ProductGender.MEN);
        assertThat(CompleteTheLook.sectionOf(ProductGender.UNISEX, "Топ в рубчик", ProductGender.WOMEN))
            .isEqualTo(ProductGender.WOMEN);
        assertThat(CompleteTheLook.sectionOf(ProductGender.UNISEX, "Топ в рубчик", null)).isNull();
    }

    @Test
    void womenThingsNeverGetMenOnesByName() {
        CompleteTheLook.Item men = new CompleteTheLook.Item(UUID.randomUUID(), "Чоловічі бавовняні штани",
            "trousers", 1000, "A", null, List.of(), List.of());
        CompleteTheLook.Item women = new CompleteTheLook.Item(UUID.randomUUID(), "Жіночі брюки",
            "trousers", 1000, "A", null, List.of(), List.of());
        CompleteTheLook.Item plain = new CompleteTheLook.Item(UUID.randomUUID(), "Брюки-2229",
            "trousers", 1000, "A", null, List.of(), List.of());
        assertThat(CompleteTheLook.sameSection(ProductGender.WOMEN, List.of(men, women, plain)))
            .containsExactly(women, plain);
        assertThat(CompleteTheLook.sameSection(ProductGender.MEN, List.of(men, women, plain)))
            .containsExactly(men, plain);
        assertThat(CompleteTheLook.genderByName("Women's top")).isEqualTo(ProductGender.WOMEN);
        assertThat(CompleteTheLook.genderByName("Men's shirt")).isEqualTo(ProductGender.MEN);
    }
}
