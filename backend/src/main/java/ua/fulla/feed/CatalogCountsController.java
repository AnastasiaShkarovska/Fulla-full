package ua.fulla.feed;

import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** {@code GET /api/catalog/counts}: public, no session; the counters of «Каталог» in the header. */
@RestController
class CatalogCountsController {

    private final CatalogCountsService service;

    CatalogCountsController(CatalogCountsService service) {
        this.service = service;
    }

    /** {@code { women: {"dresses": 12, …}, men: {…} }}; the browser may keep it as long as the server does. */
    @GetMapping("/api/catalog/counts")
    ResponseEntity<CatalogCountsService.CatalogCounts> counts() {
        return ResponseEntity.ok()
            .cacheControl(CacheControl.maxAge(CatalogCountsService.TTL).cachePublic())
            .body(service.counts());
    }
}
