package ua.fulla.feed;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import ua.fulla.products.ProductGender;

/** The rules of «Для тебе» (Recommendations), without a database. */
class RecommendationsTest {

    private int counter;

    private Recommendations.Card card(String name, String category, String color, int price, String brand,
            ProductGender gender) {
        return card(name, category, color, price, brand, gender, null, true, counter);
    }

    private Recommendations.Card card(String name, String category, String color, int price, String brand,
            ProductGender gender, String model, boolean inStock, int day) {
        UUID id = UUID.nameUUIDFromBytes(("card-" + counter++ + name).getBytes());
        var item = new CompleteTheLook.Item(id, name, category, price, brand, model,
            color == null ? List.of() : List.of(new FeedCard.Color(color, null)),
            List.of(new FeedCard.Size("M", inStock, null)));
        return new Recommendations.Card(item, brand, gender, Instant.parse("2026-12-01T00:00:00Z").plusSeconds(
            86_400L * day));
    }

    private static Recommendations.Input input(List<Recommendations.Card> liked, List<Recommendations.Card> bought,
            List<Recommendations.Card> catalogue) {
        return new Recommendations.Input("buyer-1", liked, bought, Set.of(), catalogue, null);
    }

    private static List<String> names(List<UUID> ids, List<Recommendations.Card> all) {
        return ids.stream().map(id -> all.stream().filter(c -> c.id().equals(id)).findFirst().orElseThrow()
            .item().name()).toList();
    }

    private static String brandOf(UUID id, List<Recommendations.Card> all) {
        return all.stream().filter(c -> c.id().equals(id)).findFirst().orElseThrow().brandName();
    }

    /** {@code n} women's dresses of {@code brand} at 2000 UAH, black unless said. */
    private List<Recommendations.Card> dresses(int n, String brand, String color) {
        List<Recommendations.Card> cards = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            cards.add(card("Сукня " + brand + " " + i, "dresses", color, 2000, brand, ProductGender.WOMEN));
        }
        return cards;
    }

    @Test
    void twoLikesOfACategoryGiveARowAboutTheLastOneOneLikeDoesNot() {
        var first = card("Сукня міді", "dresses", "чорний", 2000, "A", ProductGender.WOMEN);
        var last = card("Сукня сатинова", "dresses", "чорний", 2200, "A", ProductGender.WOMEN);
        var top = card("Топ", "tops", "білий", 900, "B", ProductGender.WOMEN);
        List<Recommendations.Card> all = new ArrayList<>(List.of(first, last, top));
        for (String brand : List.of("A", "B", "C", "D", "E")) {
            all.addAll(dresses(2, brand, "чорний"));
        }

        List<Recommendations.Row> rows = Recommendations.rows(input(List.of(first, last, top), List.of(), all));

        assertThat(rows).hasSize(1);
        Recommendations.Row row = rows.getFirst();
        assertThat(row.kind()).isEqualTo(Recommendations.Kind.LIKED);
        assertThat(row.source()).isEqualTo(last);
        assertThat(row.category()).isEqualTo("dresses");
        assertThat(row.items()).hasSizeBetween(Recommendations.MIN_ITEMS, Recommendations.MAX_ITEMS)
            .doesNotContain(first.id(), last.id());
        // The liked brand first, never more than 2 of a brand.
        assertThat(brandOf(row.items().getFirst(), all)).isEqualTo("A");
        assertThat(row.items().stream().filter(id -> brandOf(id, all).equals("A")).count()).isEqualTo(2);
    }

    @Test
    void candidatesAreOfThePriceRangeAndCloseColoursComeBeforeTheRest() {
        var a = card("Сукня 1", "dresses", "червоний", 2000, "A", ProductGender.WOMEN);
        var b = card("Сукня 2", "dresses", "червоний", 2000, "A", ProductGender.WOMEN);
        List<Recommendations.Card> all = new ArrayList<>(List.of(a, b));
        var cheap = card("Дешева", "dresses", "червоний", 500, "Z", ProductGender.WOMEN);
        var dear = card("Дорога", "dresses", "червоний", 3500, "Y", ProductGender.WOMEN);
        all.addAll(List.of(cheap, dear));
        List<Recommendations.Card> red = new ArrayList<>();
        List<Recommendations.Card> other = new ArrayList<>();
        for (String brand : List.of("B", "C", "D")) {
            red.add(card("Червона " + brand, "dresses", "червоний", 2500, brand, ProductGender.WOMEN));
            other.add(card("Зелена " + brand, "dresses", "зелений", 1500, brand, ProductGender.WOMEN));
        }
        all.addAll(other);
        all.addAll(red);

        Recommendations.Row row = Recommendations.rows(input(List.of(a, b), List.of(), all)).getFirst();

        assertThat(names(row.items(), all)).doesNotContain("Дешева", "Дорога");
        assertThat(names(row.items(), all).subList(0, 3)).allMatch(name -> name.startsWith("Червона"));
        assertThat(names(row.items(), all).subList(3, 6)).allMatch(name -> name.startsWith("Зелена"));
        assertThat(row.color()).isEqualTo("red");
    }

    @Test
    void oneModelOnceAndOnlyInStock() {
        var a = card("Сукня 1", "dresses", "чорний", 2000, "A", ProductGender.WOMEN);
        var b = card("Сукня 2", "dresses", "чорний", 2000, "A", ProductGender.WOMEN);
        List<Recommendations.Card> all = new ArrayList<>(List.of(a, b));
        for (String brand : List.of("B", "C", "D", "E")) {
            all.add(card("Модель " + brand + " чорна", "dresses", "чорний", 2000, brand, ProductGender.WOMEN,
                "m-" + brand, true, 0));
            all.add(card("Модель " + brand + " біла", "dresses", "білий", 2000, brand, ProductGender.WOMEN,
                "m-" + brand, true, 0));
        }
        var soldOut = card("Розпродана", "dresses", "чорний", 2000, "F", ProductGender.WOMEN, null, false, 0);
        all.add(soldOut);
        all.addAll(dresses(2, "G", "чорний"));

        Recommendations.Row row = Recommendations.rows(input(List.of(a, b), List.of(), all)).getFirst();

        assertThat(row.items()).doesNotContain(soldOut.id());
        assertThat(names(row.items(), all).stream().filter(n -> n.startsWith("Модель B"))).hasSize(1);
    }

    @Test
    void fewerThanFiveFittingCardsGiveNoRow() {
        var a = card("Сукня 1", "dresses", "чорний", 2000, "A", ProductGender.WOMEN);
        var b = card("Сукня 2", "dresses", "чорний", 2000, "A", ProductGender.WOMEN);
        List<Recommendations.Card> all = new ArrayList<>(List.of(a, b));
        all.addAll(dresses(1, "B", "чорний"));
        all.addAll(dresses(1, "C", "чорний"));
        all.addAll(dresses(1, "D", "чорний"));
        all.addAll(dresses(1, "E", "чорний"));

        assertThat(Recommendations.rows(input(List.of(a, b), List.of(), all))).isEmpty();
    }

    @Test
    void atMostTwoLikedRowsTheFreshestGroupsFirstAndNoCardTwice() {
        List<Recommendations.Card> all = new ArrayList<>();
        var dress1 = card("Сукня 1", "dresses", "чорний", 2000, "A", ProductGender.WOMEN);
        var dress2 = card("Сукня 2", "dresses", "чорний", 2000, "A", ProductGender.WOMEN);
        var skirt1 = card("Спідниця 1", "skirts", "чорний", 2000, "A", ProductGender.WOMEN);
        var skirt2 = card("Спідниця 2", "skirts", "чорний", 2000, "A", ProductGender.WOMEN);
        var top1 = card("Топ 1", "tops", "чорний", 2000, "A", ProductGender.WOMEN);
        var top2 = card("Топ 2", "tops", "чорний", 2000, "A", ProductGender.WOMEN);
        // Oldest first: dresses, then tops, the skirts liked last.
        List<Recommendations.Card> liked = List.of(dress1, dress2, top1, top2, skirt1, skirt2);
        all.addAll(liked);
        for (String category : List.of("dresses", "skirts", "tops")) {
            for (String brand : List.of("B", "C", "D", "E", "F")) {
                all.add(card(category + " " + brand, category, "чорний", 2000, brand, ProductGender.WOMEN));
            }
        }

        List<Recommendations.Row> rows = Recommendations.rows(input(liked, List.of(), all));

        assertThat(rows).extracting(Recommendations.Row::category).containsExactly("skirts", "tops");
        Set<UUID> seen = new HashSet<>();
        rows.forEach(row -> row.items().forEach(id -> assertThat(seen.add(id)).isTrue()));
    }

    @Test
    void womenGetWomenAndUnisexNeverMen() {
        var a = card("Штани 1", "trousers", "чорний", 2000, "A", ProductGender.WOMEN);
        var b = card("Штани 2", "trousers", "чорний", 2000, "A", ProductGender.WOMEN);
        List<Recommendations.Card> all = new ArrayList<>(List.of(a, b));
        for (String brand : List.of("B", "C", "D")) {
            all.add(card("Штани " + brand, "trousers", "чорний", 2000, brand, ProductGender.WOMEN));
            all.add(card("Штани унісекс " + brand, "trousers", "чорний", 2000, brand, ProductGender.UNISEX));
            all.add(card("Штани мужні " + brand, "trousers", "чорний", 2000, brand, ProductGender.MEN));
        }
        all.add(card("Штани чоловічі", "trousers", "чорний", 2000, "E", ProductGender.UNISEX));

        Recommendations.Row row = Recommendations.rows(input(List.of(a, b), List.of(), all)).getFirst();

        assertThat(names(row.items(), all)).noneMatch(n -> n.contains("мужні") || n.contains("чоловічі"))
            .anyMatch(n -> n.contains("унісекс"));
    }

    @Test
    void theLastPurchaseGetsWhatGoesWithItFromCompleteTheLook() {
        var jeans = card("Джинси", "trousers", "синій", 2000, "A", ProductGender.WOMEN);
        List<Recommendations.Card> all = new ArrayList<>(List.of(jeans));
        for (String brand : List.of("B", "C", "D", "E", "F", "G")) {
            all.add(card("Сорочка " + brand, "shirts", "білий", 1500, brand, ProductGender.WOMEN));
            all.add(card("Спідниця " + brand, "skirts", "білий", 1500, brand, ProductGender.WOMEN));
        }

        List<Recommendations.Row> rows = Recommendations.rows(input(List.of(), List.of(jeans), all));

        assertThat(rows).hasSize(1);
        Recommendations.Row row = rows.getFirst();
        assertThat(row.kind()).isEqualTo(Recommendations.Kind.BOUGHT);
        assertThat(row.source()).isEqualTo(jeans);
        assertThat(names(row.items(), all)).allMatch(n -> n.startsWith("Сорочка"));
        assertThat(row.items()).hasSizeGreaterThanOrEqualTo(Recommendations.MIN_ITEMS);
    }

    @Test
    void aBrandLikedThreeTimesGetsItsNewestUnseenCards() {
        List<Recommendations.Card> liked = new ArrayList<>();
        liked.add(card("Сукня", "dresses", "чорний", 2000, "Gunia", ProductGender.WOMEN));
        liked.add(card("Топ", "tops", "білий", 900, "Gunia", ProductGender.WOMEN));
        liked.add(card("Светр", "knitwear", "сірий", 1800, "Gunia", ProductGender.WOMEN));
        List<Recommendations.Card> all = new ArrayList<>(liked);
        List<Recommendations.Card> brandCards = new ArrayList<>();
        for (int day = 0; day < 8; day++) {
            brandCards.add(card("Новинка " + day, "other", null, 1000, "Gunia", ProductGender.WOMEN, null, true,
                day));
        }
        var seen = brandCards.get(7);
        all.addAll(brandCards);
        all.add(card("Чужа", "other", null, 1000, "Other", ProductGender.WOMEN, null, true, 30));

        var rows = Recommendations.rows(new Recommendations.Input("buyer-1", liked, List.of(), Set.of(seen.id()), all,
            null));

        assertThat(rows).hasSize(1);
        Recommendations.Row row = rows.getFirst();
        assertThat(row.kind()).isEqualTo(Recommendations.Kind.BRAND);
        assertThat(row.brandKey()).isEqualTo(BrandKey.of("Gunia"));
        // The newest first, the seen one left out, nothing of another brand.
        assertThat(names(row.items(), all)).startsWith("Новинка 6", "Новинка 5").doesNotContain("Новинка 7", "Чужа");
        assertThat(Recommendations.favouriteBrand(liked.subList(0, 2))).isNull();
    }

    @Test
    void theOrderIsStableForABuyerAndDiffersBetweenBuyers() {
        var a = card("Сукня 1", "dresses", "чорний", 2000, "A", ProductGender.WOMEN);
        var b = card("Сукня 2", "dresses", "чорний", 2000, "A", ProductGender.WOMEN);
        List<Recommendations.Card> all = new ArrayList<>(List.of(a, b));
        for (int i = 0; i < 20; i++) {
            all.addAll(dresses(1, "B" + i, "зелений"));
        }
        var one = Recommendations.rows(input(List.of(a, b), List.of(), all)).getFirst().items();
        var again = Recommendations.rows(input(List.of(a, b), List.of(), new ArrayList<>(all.reversed())))
            .getFirst().items();
        var other = Recommendations.rows(new Recommendations.Input("buyer-2", List.of(a, b), List.of(), Set.of(), all,
            null)).getFirst().items();

        assertThat(again).isEqualTo(one);
        assertThat(other).isNotEqualTo(one);
    }

    @Test
    void neverMoreThanFourRows() {
        List<Recommendations.Card> liked = new ArrayList<>();
        List<Recommendations.Card> all = new ArrayList<>();
        for (String category : List.of("dresses", "skirts", "tops")) {
            liked.add(card(category + " 1", category, "чорний", 2000, "Gunia", ProductGender.WOMEN));
            liked.add(card(category + " 2", category, "чорний", 2000, "Gunia", ProductGender.WOMEN));
            for (int i = 0; i < 12; i++) {
                all.add(card(category + " x" + i, category, "чорний", 2000, i < 6 ? "Gunia" : "B" + i,
                    ProductGender.WOMEN));
            }
        }
        var jeans = card("Джинси", "trousers", "синій", 2000, "A", ProductGender.WOMEN);
        all.addAll(liked);
        all.add(jeans);
        for (int i = 0; i < 6; i++) {
            all.add(card("Сорочка " + i, "shirts", "білий", 1500, "S" + i, ProductGender.WOMEN));
        }

        var rows = Recommendations.rows(input(liked, List.of(jeans), all));

        assertThat(rows).hasSizeLessThanOrEqualTo(Recommendations.MAX_ROWS);
        assertThat(rows).extracting(Recommendations.Row::kind)
            .containsExactly(Recommendations.Kind.LIKED, Recommendations.Kind.LIKED, Recommendations.Kind.BOUGHT,
                Recommendations.Kind.BRAND);
    }
}
