package ua.fulla.returns;

import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import ua.fulla.common.CheckoutProperties;
import ua.fulla.common.SessionAccount;

/**
 * The buyer's returns (ADR-0034): {@code /api/returns/**}, ROLE_BUYER (SecurityConfig). Only the
 * buyer's own requests about its own orders; anything else is 404. Off (404) without checkout.
 */
@RestController
class BuyerReturnsController {

    private final ReturnService service;
    private final CheckoutProperties checkout;

    BuyerReturnsController(ReturnService service, CheckoutProperties checkout) {
        this.service = service;
        this.checkout = checkout;
    }

    @GetMapping("/api/returns")
    List<ReturnViews.Summary> list(@AuthenticationPrincipal SessionAccount buyer) {
        checkout.requireEnabled();
        return service.buyerList(buyer.accountId());
    }

    /** The buyer's brand orders that can still get a request (delivered ≤ 14 days ago, an item left). */
    @GetMapping("/api/returns/eligible")
    List<ReturnViews.Eligible> eligible(@AuthenticationPrincipal SessionAccount buyer) {
        checkout.requireEnabled();
        return service.eligible(buyer.accountId());
    }

    /** What can be returned or exchanged in a brand order, and who pays the shipping — before sending. */
    @GetMapping("/api/returns/options")
    ReturnViews.Options options(@AuthenticationPrincipal SessionAccount buyer,
            @RequestParam(required = false) UUID brandOrderId) {
        checkout.requireEnabled();
        return service.options(buyer.accountId(), brandOrderId);
    }

    /** multipart/form-data: the part {@code request} (JSON) and up to 3 parts {@code photos}. */
    @PostMapping(value = "/api/returns", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    ReturnViews.Details createWithPhotos(@AuthenticationPrincipal SessionAccount buyer,
            @RequestPart(name = "request", required = false) ReturnViews.CreateRequest request,
            @RequestPart(name = "photos", required = false) List<MultipartFile> photos) {
        checkout.requireEnabled();
        return service.create(buyer.accountId(), request, ReturnPhotos.read(photos));
    }

    /** The same without photos, as plain JSON. */
    @PostMapping(value = "/api/returns", consumes = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    ReturnViews.Details create(@AuthenticationPrincipal SessionAccount buyer,
            @RequestBody ReturnViews.CreateRequest request) {
        checkout.requireEnabled();
        return service.create(buyer.accountId(), request, List.of());
    }

    @GetMapping("/api/returns/{id}")
    ReturnViews.Details details(@AuthenticationPrincipal SessionAccount buyer, @PathVariable UUID id) {
        checkout.requireEnabled();
        return service.buyerDetails(buyer.accountId(), id);
    }

    @PostMapping("/api/returns/{id}/cancel")
    ReturnViews.Details cancel(@AuthenticationPrincipal SessionAccount buyer, @PathVariable UUID id) {
        checkout.requireEnabled();
        return service.cancel(buyer.accountId(), id);
    }

    @PostMapping("/api/returns/{id}/ship-back")
    ReturnViews.Details shipBack(@AuthenticationPrincipal SessionAccount buyer, @PathVariable UUID id,
            @RequestBody ReturnViews.TtnRequest body) {
        checkout.requireEnabled();
        return service.shipBack(buyer.accountId(), id, body.ttn());
    }

    @PostMapping("/api/returns/{id}/dispute")
    ReturnViews.Details dispute(@AuthenticationPrincipal SessionAccount buyer, @PathVariable UUID id,
            @RequestBody(required = false) ReturnViews.CommentRequest body) {
        checkout.requireEnabled();
        return service.dispute(buyer.accountId(), id, body == null ? null : body.comment());
    }

    @PostMapping("/api/returns/{id}/close")
    ReturnViews.Details close(@AuthenticationPrincipal SessionAccount buyer, @PathVariable UUID id) {
        checkout.requireEnabled();
        return service.close(buyer.accountId(), id);
    }

    @GetMapping("/api/returns/{id}/photos/{imageId}")
    ResponseEntity<byte[]> photo(@AuthenticationPrincipal SessionAccount buyer, @PathVariable UUID id,
            @PathVariable UUID imageId) {
        checkout.requireEnabled();
        return ReturnPhotos.serve(service.photo(ReturnService.Side.BUYER, buyer.accountId(), id, imageId));
    }
}
