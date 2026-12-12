package ua.fulla.feed;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;

/**
 * What the swipe feed gets besides the cards (ADR-0031): the «сезонний профіль» of the buyer's
 * place (season, weather class, rain — never coordinates or temperatures) and the products liked
 * in the last 24 hours. The forecast is cached per region for {@link FeedRules#WEATHER_CACHE},
 * the popular list for {@link FeedRules#POPULAR_CACHE}: a swipe never calls out.
 */
@Service
class FeedSignalsService {

    static final ZoneId KYIV = ZoneId.of("Europe/Kyiv");

    enum Weather { COLD, HOT, MILD }

    record Signals(Season season, Weather weather, boolean rain, List<ProductLikeRepository.Popular> popular) {}

    private record CachedWeather(Instant until, Optional<WeatherClient.Forecast> forecast) {}

    private record CachedPopular(Instant until, List<ProductLikeRepository.Popular> items) {}

    private final WeatherClient weather;
    private final ProductLikeRepository likes;
    private final Clock clock;
    private final Map<String, CachedWeather> forecasts = new ConcurrentHashMap<>();
    private volatile CachedPopular popular = new CachedPopular(Instant.MIN, List.of());

    @org.springframework.beans.factory.annotation.Autowired
    FeedSignalsService(WeatherClient weather, ProductLikeRepository likes) {
        this(weather, likes, Clock.systemUTC());
    }

    FeedSignalsService(WeatherClient weather, ProductLikeRepository likes, Clock clock) {
        this.weather = weather;
        this.likes = likes;
        this.clock = clock;
    }

    Signals signals(String place) {
        Instant now = clock.instant();
        Season season = Season.of(LocalDate.ofInstant(now, KYIV));
        Optional<WeatherClient.Forecast> forecast = forecast(WeatherPlaces.of(place), now);
        return new Signals(season,
            forecast.map(FeedSignalsService::classify).orElse(null),
            forecast.map(FeedSignalsService::isRain).orElse(false),
            popular(now));
    }

    /** One anonymous like; 404 for an unknown or unpublished product. */
    void like(UUID productId) {
        if (!likes.record(productId)) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Unknown or unpublished product");
        }
    }

    /** Below COLD_BELOW_C → COLD, above HOT_ABOVE_C → HOT, else MILD. */
    static Weather classify(WeatherClient.Forecast forecast) {
        if (forecast.meanC() < FeedRules.COLD_BELOW_C) {
            return Weather.COLD;
        }
        if (forecast.meanC() > FeedRules.HOT_ABOVE_C) {
            return Weather.HOT;
        }
        return Weather.MILD;
    }

    static boolean isRain(WeatherClient.Forecast forecast) {
        return forecast.precipitationMm() >= FeedRules.RAIN_MM
            || forecast.precipitationProbability() >= FeedRules.RAIN_PROBABILITY;
    }

    private Optional<WeatherClient.Forecast> forecast(WeatherPlaces.Point point, Instant now) {
        CachedWeather cached = forecasts.get(point.region());
        if (cached != null && now.isBefore(cached.until())) {
            return cached.forecast();
        }
        Optional<WeatherClient.Forecast> fresh = weather.today(point.latitude(), point.longitude());
        forecasts.put(point.region(), new CachedWeather(
            now.plus(fresh.isPresent() ? FeedRules.WEATHER_CACHE : FeedRules.WEATHER_RETRY), fresh));
        return fresh;
    }

    private List<ProductLikeRepository.Popular> popular(Instant now) {
        CachedPopular cached = popular;
        if (now.isBefore(cached.until())) {
            return cached.items();
        }
        List<ProductLikeRepository.Popular> fresh = likes.popular(FeedRules.POPULAR_WINDOW_HOURS, FeedRules.POPULAR_LIMIT);
        popular = new CachedPopular(now.plus(FeedRules.POPULAR_CACHE), fresh);
        return fresh;
    }
}
