package ua.fulla.feed;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.AttemptLimiter;

/**
 * {@code GET /api/feed/signals} and {@code POST /api/feed/likes} (ADR-0031): public, no session
 * needed, nothing about the buyer is stored.
 */
@RestController
class FeedSignalsController {

    record LikeRequest(@NotNull(message = "VALIDATION_FAILED: productId is required") UUID productId) {}

    record PopularProduct(UUID productId, int likes) {}

    /** The «сезонний профіль» (weather null = no forecast) and the likes of the last 24 hours. */
    record SignalsResponse(Season season, FeedSignalsService.Weather weather, boolean rain,
            List<PopularProduct> popular) {}

    private final FeedSignalsService service;
    private final AttemptLimiter likeLimiter;

    FeedSignalsController(FeedSignalsService service,
            @Value("${fulla.feed.max-likes-per-minute:60}") int maxLikesPerMinute) {
        this.service = service;
        this.likeLimiter = AttemptLimiter.perMinute(maxLikesPerMinute, "Too many likes, try again in a minute");
    }

    /** {@code place}: «all», «region:<key>» or «city:<key>» of cities.json; anything else = all. */
    @GetMapping("/api/feed/signals")
    SignalsResponse signals(@RequestParam(required = false) String place) {
        FeedSignalsService.Signals signals = service.signals(place);
        return new SignalsResponse(signals.season(), signals.weather(), signals.rain(),
            signals.popular().stream().map(p -> new PopularProduct(p.productId(), p.likes())).toList());
    }

    /** One like (a favourite added or a swipe right); 204, 404 for an unknown product. */
    @PostMapping("/api/feed/likes")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void like(@Valid @RequestBody LikeRequest body, HttpServletRequest request) {
        likeLimiter.check(request);
        service.like(body.productId());
    }
}
