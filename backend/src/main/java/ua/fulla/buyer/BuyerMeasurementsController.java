package ua.fulla.buyer;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.SessionAccount;

/**
 * {@code /api/me/measurements} («Мої мірки», «Пошиття під мірки»): ROLE_BUYER only
 * (SecurityConfig, {@code /api/me/**}), CSRF on, 404 while checkout is off. The buyer always
 * comes from the session: nobody else reads them (a brand sees only the measurements of an
 * item in its own order).
 */
@RestController
class BuyerMeasurementsController {

    /** {@code measurements}: cm by key (common.Measurements); {} = none saved. */
    record MeasurementsResponse(Map<String, BigDecimal> measurements,
            @JsonInclude(JsonInclude.Include.NON_NULL) Instant updatedAt) {}

    record MeasurementsRequest(Map<String, BigDecimal> measurements) {}

    private final BuyerMeasurementsService service;

    BuyerMeasurementsController(BuyerMeasurementsService service) {
        this.service = service;
    }

    @GetMapping("/api/me/measurements")
    MeasurementsResponse get(@AuthenticationPrincipal SessionAccount buyer) {
        return response(service.get(buyer.accountId()));
    }

    @PutMapping("/api/me/measurements")
    MeasurementsResponse save(@AuthenticationPrincipal SessionAccount buyer, @RequestBody MeasurementsRequest body) {
        return response(service.save(buyer.accountId(), body == null ? null : body.measurements()));
    }

    @DeleteMapping("/api/me/measurements")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@AuthenticationPrincipal SessionAccount buyer) {
        service.delete(buyer.accountId());
    }

    private static MeasurementsResponse response(BuyerMeasurementsService.Saved saved) {
        return new MeasurementsResponse(saved.measurements(), saved.updatedAt());
    }
}
