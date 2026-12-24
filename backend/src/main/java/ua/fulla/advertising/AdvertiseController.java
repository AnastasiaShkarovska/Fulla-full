package ua.fulla.advertising;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.advertising.AdvertiseViews.AdvertiseRequestBody;
import ua.fulla.advertising.AdvertiseViews.AdvertiseRequestView;
import ua.fulla.common.AttemptLimiter;

/** The public form (CSRF as everywhere) and the administrator's list (ROLE_ADMIN on {@code /api/admin/**}). */
@RestController
class AdvertiseController {

    private final AdvertiseService service;
    private final AttemptLimiter limiter;

    AdvertiseController(AdvertiseService service,
            @Value("${fulla.advertising.max-requests-per-minute}") int maxPerMinute) {
        this.service = service;
        this.limiter = AttemptLimiter.perMinute(maxPerMinute, "Too many advertising requests, try again in a minute");
    }

    /** The address is only counted in memory for a minute, never stored. */
    @PostMapping("/api/advertise-requests")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void create(@Valid @RequestBody AdvertiseRequestBody body, HttpServletRequest request) {
        limiter.check(request);
        service.save(body);
    }

    @GetMapping("/api/admin/advertise-requests")
    List<AdvertiseRequestView> list() {
        return service.newest();
    }
}
