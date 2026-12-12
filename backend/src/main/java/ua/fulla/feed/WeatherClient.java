package ua.fulla.feed;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Locale;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Today's forecast of a point from Open-Meteo (free, no key; ADR-0031 п. 4). Only the place's
 * regional centre is sent — nothing about the buyer. Any failure is an empty answer: the feed
 * then uses the season alone. {@code fulla.weather.enabled=false} (tests) never calls out.
 */
@Component
class WeatherClient {

    private static final Logger log = LoggerFactory.getLogger(WeatherClient.class);
    private static final Duration TIMEOUT = Duration.ofSeconds(5);

    /** Today: mean of the day's minimum and maximum, °C; precipitation, mm; its probability, %. */
    record Forecast(double meanC, double precipitationMm, int precipitationProbability) {}

    private final boolean enabled;
    private final String baseUrl;
    private final HttpClient client;
    private final JsonMapper json = JsonMapper.builder().build();

    WeatherClient(@Value("${fulla.weather.enabled:true}") boolean enabled,
            @Value("${fulla.weather.base-url:https://api.open-meteo.com/v1/forecast}") String baseUrl) {
        this.enabled = enabled;
        this.baseUrl = baseUrl;
        this.client = HttpClient.newBuilder().connectTimeout(TIMEOUT)
            .followRedirects(HttpClient.Redirect.NEVER).build();
    }

    Optional<Forecast> today(double latitude, double longitude) {
        if (!enabled) {
            return Optional.empty();
        }
        String url = String.format(Locale.ROOT,
            "%s?latitude=%.2f&longitude=%.2f&daily=temperature_2m_max,temperature_2m_min,"
                + "precipitation_sum,precipitation_probability_max&timezone=Europe%%2FKyiv&forecast_days=1",
            baseUrl, latitude, longitude);
        try {
            HttpResponse<String> response = client.send(
                HttpRequest.newBuilder(URI.create(url)).timeout(TIMEOUT).GET().build(),
                HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() != 200) {
                log.warn("Open-Meteo answered {}", response.statusCode());
                return Optional.empty();
            }
            return parse(response.body());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return Optional.empty();
        } catch (Exception e) {
            log.warn("Open-Meteo is not available: {}", e.toString());
            return Optional.empty();
        }
    }

    /** The first day of Open-Meteo's {@code daily} block; empty when a value is missing. */
    Optional<Forecast> parse(String body) {
        try {
            JsonNode daily = json.readTree(body).path("daily");
            JsonNode max = daily.path("temperature_2m_max").path(0);
            JsonNode min = daily.path("temperature_2m_min").path(0);
            if (!max.isNumber() || !min.isNumber()) {
                return Optional.empty();
            }
            JsonNode rain = daily.path("precipitation_sum").path(0);
            JsonNode probability = daily.path("precipitation_probability_max").path(0);
            return Optional.of(new Forecast((max.asDouble() + min.asDouble()) / 2,
                rain.isNumber() ? rain.asDouble() : 0,
                probability.isNumber() ? probability.asInt() : 0));
        } catch (RuntimeException e) {
            return Optional.empty();
        }
    }
}
