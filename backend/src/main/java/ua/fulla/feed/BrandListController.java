package ua.fulla.feed;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.AttemptLimiter;

/** {@code GET /api/brands} (api.md §2.2, ADR-0015) and {@code POST /api/brands/clicks}: public, no session needed. */
@RestController
class BrandListController {

    /**
     * A click on a brand. The key goes in the body, not in the path: brand names may contain
     * "/" or "%", which the URL firewall refuses in a path.
     */
    record BrandClickRequest(
            @NotBlank(message = "VALIDATION_FAILED: key is required")
            @Size(max = 100, message = "VALIDATION_FAILED: key must have at most 100 characters")
            String key) {}

    private final BrandListService service;
    private final AttemptLimiter clickLimiter;

    BrandListController(BrandListService service,
            @Value("${fulla.brands.max-clicks-per-minute:30}") int maxClicksPerMinute) {
        this.service = service;
        this.clickLimiter = AttemptLimiter.perMinute(maxClicksPerMinute, "Too many brand clicks, try again in a minute");
    }

    /** Brands that have Published cards, by name; an empty list is valid. */
    @GetMapping("/api/brands")
    List<BrandSummary> brands() {
        return service.brands();
    }

    /** One click on a brand tile or «Перейти на сайт бренду»; 204 also for a repeated click. */
    @PostMapping("/api/brands/clicks")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void click(@Valid @RequestBody BrandClickRequest body, HttpServletRequest request) {
        clickLimiter.check(request);
        service.click(body.key());
    }
}
