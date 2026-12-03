package ua.fulla.delivery;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.AttemptLimiter;
import ua.fulla.delivery.DeliveryService.City;
import ua.fulla.delivery.DeliveryService.Found;
import ua.fulla.delivery.DeliveryService.Warehouse;
import ua.fulla.delivery.DeliveryService.WarehouseType;

/**
 * Nova Poshta search for /checkout (ADR-0029): {@code GET /api/delivery/cities?q=} and
 * {@code GET /api/delivery/warehouses?cityRef=&type=WAREHOUSE|POSTOMAT&q=}. Public, limited per IP.
 * {@code mock: true} = the built-in development list.
 */
@RestController
@EnableConfigurationProperties(NovaPoshtaProperties.class)
class DeliveryController {

    private final DeliveryService service;
    private final AttemptLimiter limiter;

    DeliveryController(DeliveryService service, NovaPoshtaProperties properties) {
        this.service = service;
        this.limiter = AttemptLimiter.perMinute(properties.maxRequestsPerMinute(),
            "Too many delivery searches, try again in a minute");
    }

    @GetMapping("/api/delivery/cities")
    Found<City> cities(@RequestParam(defaultValue = "") String q, HttpServletRequest request) {
        limiter.check(request);
        return service.cities(q);
    }

    @GetMapping("/api/delivery/warehouses")
    Found<Warehouse> warehouses(@RequestParam String cityRef,
            @RequestParam(defaultValue = "WAREHOUSE") WarehouseType type,
            @RequestParam(defaultValue = "") String q, HttpServletRequest request) {
        limiter.check(request);
        return service.warehouses(cityRef, type, q);
    }
}
