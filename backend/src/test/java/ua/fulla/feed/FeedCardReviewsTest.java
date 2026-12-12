package ua.fulla.feed;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;

import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.json.JsonMapper;

/** «★ 4.6 · 12» on the cards: every card of a page gets its published reviews' count and average. */
@SpringBootTest
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class FeedCardReviewsTest {

    @Autowired
    FeedRepository repository;

    @Autowired
    JdbcClient jdbc;

    @Test
    void countAndAverageOfThePublishedReviewsOnly() {
        UUID brand = jdbc.sql("INSERT INTO brand_accounts (email, password_hash) VALUES (:e, 'x') RETURNING id")
            .param("e", "stars-" + UUID.randomUUID() + "@example.com").query(UUID.class).single();
        jdbc.sql("INSERT INTO brand_profiles (brand_id, name) VALUES (:id, 'Зірки')").param("id", brand).update();
        UUID rated = product(brand);
        UUID plain = product(brand);
        review(rated, 5, "published");
        review(rated, 4, "published");
        review(rated, 4, "published");
        review(rated, 1, "hidden");
        review(rated, 1, "deleted");

        List<FeedCard> cards = repository.publishedByIds(List.of(rated, plain));
        FeedCard first = cards.stream().filter(c -> c.id().equals(rated)).findFirst().orElseThrow();
        FeedCard second = cards.stream().filter(c -> c.id().equals(plain)).findFirst().orElseThrow();
        assertThat(first.reviewsCount()).isEqualTo(3);
        assertThat(first.ratingAverage()).isEqualTo(4.3);
        assertThat(second.reviewsCount()).isNull();
        assertThat(second.ratingAverage()).isNull();

        // Without reviews both are left out of the JSON.
        String json = JsonMapper.builder().build().writeValueAsString(second);
        assertThat(json).doesNotContain("reviewsCount").doesNotContain("ratingAverage");
        assertThat(JsonMapper.builder().build().writeValueAsString(first))
            .contains("\"reviewsCount\":3").contains("\"ratingAverage\":4.3");
    }

    private UUID product(UUID brand) {
        return jdbc.sql("""
                INSERT INTO products (brand_id, name, price_uah, photo_url, product_url, status, published_at)
                VALUES (:brand, 'Річ', 900, 'https://cdn.example.com/a.jpg', 'https://shop.example.com/a',
                        'published', now())
                RETURNING id
                """).param("brand", brand).query(UUID.class).single();
    }

    private void review(UUID product, int rating, String status) {
        UUID buyer = jdbc.sql("""
                INSERT INTO buyer_accounts (email, password_hash, display_name) VALUES (:e, 'x', 'Олена')
                RETURNING id
                """).param("e", "b-" + UUID.randomUUID() + "@example.com").query(UUID.class).single();
        jdbc.sql("""
                INSERT INTO product_reviews (product_id, buyer_id, rating, text, status)
                VALUES (:p, :b, :r, 'Текст', :s)
                """).param("p", product).param("b", buyer).param("r", rating).param("s", status).update();
    }
}
