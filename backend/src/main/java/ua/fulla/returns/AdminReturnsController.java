package ua.fulla.returns;

import java.util.List;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.CheckoutProperties;
import ua.fulla.common.SessionAccount;

/** The administrator's view of all returns and the disputes (ADR-0034): ROLE_ADMIN on {@code /api/admin/**}. */
@RestController
class AdminReturnsController {

    private final ReturnService service;
    private final CheckoutProperties checkout;

    AdminReturnsController(ReturnService service, CheckoutProperties checkout) {
        this.service = service;
        this.checkout = checkout;
    }

    @GetMapping("/api/admin/returns")
    List<ReturnViews.Summary> list(@RequestParam(required = false) String status) {
        checkout.requireEnabled();
        return service.adminList(status);
    }

    @GetMapping("/api/admin/returns/{id}")
    ReturnViews.Details details(@PathVariable UUID id) {
        checkout.requireEnabled();
        return service.adminDetails(id);
    }

    /** A dispute: {@code decision} APPROVE (the brand goes on with it) or REJECT (closed). */
    @PostMapping("/api/admin/returns/{id}/resolve")
    ReturnViews.Details resolve(@AuthenticationPrincipal SessionAccount admin, @PathVariable UUID id,
            @RequestBody(required = false) ReturnViews.ResolveRequest body) {
        checkout.requireEnabled();
        return service.resolve(admin.accountId(), id, body);
    }

    @GetMapping("/api/admin/returns/{id}/photos/{imageId}")
    ResponseEntity<byte[]> photo(@AuthenticationPrincipal SessionAccount admin, @PathVariable UUID id,
            @PathVariable UUID imageId) {
        checkout.requireEnabled();
        return ReturnPhotos.serve(service.photo(ReturnService.Side.ADMIN, admin.accountId(), id, imageId));
    }
}
