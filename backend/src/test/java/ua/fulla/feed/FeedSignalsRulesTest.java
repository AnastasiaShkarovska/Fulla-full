package ua.fulla.feed;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

/** The pure rules of ADR-0031 on the server: season, weather classes, caches. No database. */
class FeedSignalsRulesTest {

    @Test
    void seasonsOfUkraine() {
        assertThat(Season.of(LocalDate.of(2026, 12, 11))).isEqualTo(Season.WINTER);
        assertThat(Season.of(LocalDate.of(2027, 2, 28))).isEqualTo(Season.WINTER);
        assertThat(Season.of(LocalDate.of(2027, 3, 1))).isEqualTo(Season.SPRING);
        assertThat(Season.of(LocalDate.of(2027, 7, 15))).isEqualTo(Season.SUMMER);
        assertThat(Season.of(LocalDate.of(2027, 10, 1))).isEqualTo(Season.AUTUMN);
    }

    @Test
    void weatherClassesUseTheThresholds() {
        assertThat(FeedSignalsService.classify(new WeatherClient.Forecast(4.9, 0, 0)))
            .isEqualTo(FeedSignalsService.Weather.COLD);
        assertThat(FeedSignalsService.classify(new WeatherClient.Forecast(5, 0, 0)))
            .isEqualTo(FeedSignalsService.Weather.MILD);
        assertThat(FeedSignalsService.classify(new WeatherClient.Forecast(22, 0, 0)))
            .isEqualTo(FeedSignalsService.Weather.MILD);
        assertThat(FeedSignalsService.classify(new WeatherClient.Forecast(22.1, 0, 0)))
            .isEqualTo(FeedSignalsService.Weather.HOT);
        assertThat(FeedSignalsService.isRain(new WeatherClient.Forecast(10, 1.0, 0))).isTrue();
        assertThat(FeedSignalsService.isRain(new WeatherClient.Forecast(10, 0, 60))).isTrue();
        assertThat(FeedSignalsService.isRain(new WeatherClient.Forecast(10, 0.5, 30))).isFalse();
    }

    @Test
    void openMeteoAnswerIsRead() {
        WeatherClient client = new WeatherClient(false, "http://unused");
        assertThat(client.parse("""
                {"daily":{"time":["2026-12-11"],"temperature_2m_max":[3.0],"temperature_2m_min":[-3.0],
                 "precipitation_sum":[2.5],"precipitation_probability_max":[80]}}
                """)).contains(new WeatherClient.Forecast(0.0, 2.5, 80));
        assertThat(client.parse("{\"daily\":{}}")).isEmpty();
        assertThat(client.parse("not json")).isEmpty();
    }

    @Test
    void disabledClientNeverCallsOut() {
        assertThat(new WeatherClient(false, "http://127.0.0.1:1").today(50, 30)).isEmpty();
    }

    @Test
    void placesResolveToRegionalCentresAndUnknownToKyiv() {
        assertThat(WeatherPlaces.of("region:lvivska").region()).isEqualTo("lvivska");
        assertThat(WeatherPlaces.of("city:lviv").region()).isEqualTo("lvivska");
        assertThat(WeatherPlaces.of("all").region()).isEqualTo("kyiv-city");
        assertThat(WeatherPlaces.of("city:nowhere").region()).isEqualTo("kyiv-city");
        assertThat(WeatherPlaces.of(null).region()).isEqualTo("kyiv-city");
    }

    @Test
    void forecastIsFetchedOncePerRegionInThreeHoursAndWithoutItOnlyTheSeasonCounts() {
        AtomicInteger calls = new AtomicInteger();
        MutableClock clock = new MutableClock(Instant.parse("2026-12-11T10:00:00Z"));
        WeatherClient cold = new WeatherClient(false, "http://unused") {
            @Override
            Optional<Forecast> today(double latitude, double longitude) {
                calls.incrementAndGet();
                return Optional.of(new Forecast(-2, 0, 10));
            }
        };
        FeedSignalsService service = new FeedSignalsService(cold, noLikes(), clock);

        FeedSignalsService.Signals first = service.signals("city:lviv");
        assertThat(first.season()).isEqualTo(Season.WINTER);
        assertThat(first.weather()).isEqualTo(FeedSignalsService.Weather.COLD);
        service.signals("region:lvivska");
        clock.advance(FeedRules.WEATHER_CACHE.minusMinutes(1));
        service.signals("city:lviv");
        assertThat(calls).hasValue(1);
        clock.advance(Duration.ofMinutes(2));
        service.signals("city:lviv");
        assertThat(calls).hasValue(2);

        WeatherClient down = new WeatherClient(false, "http://unused");
        FeedSignalsService seasonOnly = new FeedSignalsService(down, noLikes(), clock);
        FeedSignalsService.Signals signals = seasonOnly.signals("all");
        assertThat(signals.weather()).isNull();
        assertThat(signals.rain()).isFalse();
        assertThat(signals.season()).isEqualTo(Season.WINTER);
    }

    @Test
    void popularListIsCountedAgainOnlyAfterItsCache() {
        AtomicInteger counts = new AtomicInteger();
        MutableClock clock = new MutableClock(Instant.parse("2026-12-11T10:00:00Z"));
        ProductLikeRepository likes = new ProductLikeRepository(null) {
            @Override
            List<Popular> popular(int hours, int limit) {
                assertThat(hours).isEqualTo(24);
                counts.incrementAndGet();
                return List.of();
            }
        };
        FeedSignalsService service = new FeedSignalsService(new WeatherClient(false, "x"), likes, clock);
        service.signals("all");
        service.signals("all");
        assertThat(counts).hasValue(1);
        clock.advance(FeedRules.POPULAR_CACHE.plusSeconds(1));
        service.signals("all");
        assertThat(counts).hasValue(2);
    }

    private static ProductLikeRepository noLikes() {
        return new ProductLikeRepository(null) {
            @Override
            List<Popular> popular(int hours, int limit) {
                return List.of();
            }
        };
    }

    private static final class MutableClock extends Clock {
        private Instant now;

        MutableClock(Instant now) {
            this.now = now;
        }

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        @Override
        public ZoneOffset getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(java.time.ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
