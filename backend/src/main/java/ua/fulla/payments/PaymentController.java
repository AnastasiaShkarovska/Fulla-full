package ua.fulla.payments;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.http.HttpStatus;

/**
 * Payment callbacks (ADR-0029, ADR-0033). {@code POST /api/payments/liqpay/callback/{brandOrderId}}:
 * LiqPay's server calls it (form {@code data}, {@code signature}) for one brand's part; no session
 * and no CSRF token, so the signature with that brand's private key is the only proof
 * (SecurityConfig ignores CSRF on these paths). {@code POST
 * /api/payments/fake/{paymentId}/complete}: the local fake page; 404 unless the provider is fake.
 */
@RestController
class PaymentController {

    record FakeCompleteRequest(@NotNull(message = "VALIDATION_FAILED: success is required") Boolean success) {}

    private final PaymentService service;

    PaymentController(PaymentService service) {
        this.service = service;
    }

    @PostMapping(path = "/api/payments/liqpay/callback/{brandOrderId}",
        consumes = MediaType.APPLICATION_FORM_URLENCODED_VALUE)
    @ResponseStatus(HttpStatus.OK)
    void liqpayCallback(@PathVariable UUID brandOrderId, @RequestParam(required = false) String data,
            @RequestParam(required = false) String signature) {
        service.handleCallback("liqpay", brandOrderId, Map.of("data", data == null ? "" : data,
            "signature", signature == null ? "" : signature));
    }

    @PostMapping("/api/payments/fake/{paymentId}/complete")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void fakeComplete(@PathVariable UUID paymentId, @Valid @RequestBody FakeCompleteRequest body) {
        service.completeFake(paymentId, body.success());
    }
}
