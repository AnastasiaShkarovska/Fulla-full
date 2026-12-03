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
 * Payment callbacks (ADR-0029). {@code POST /api/payments/liqpay/callback}: LiqPay's server
 * calls it (form {@code data}, {@code signature}); no session and no CSRF token, so the signature
 * is the only proof (SecurityConfig ignores CSRF on this one path). {@code POST
 * /api/payments/fake/{paymentId}/complete}: the local fake page; 404 unless the provider is fake.
 */
@RestController
class PaymentController {

    record FakeCompleteRequest(@NotNull(message = "VALIDATION_FAILED: success is required") Boolean success) {}

    private final PaymentService service;

    PaymentController(PaymentService service) {
        this.service = service;
    }

    @PostMapping(path = "/api/payments/liqpay/callback", consumes = MediaType.APPLICATION_FORM_URLENCODED_VALUE)
    @ResponseStatus(HttpStatus.OK)
    void liqpayCallback(@RequestParam(required = false) String data, @RequestParam(required = false) String signature) {
        service.handleCallback("liqpay", Map.of("data", data == null ? "" : data,
            "signature", signature == null ? "" : signature));
    }

    @PostMapping("/api/payments/fake/{paymentId}/complete")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void fakeComplete(@PathVariable UUID paymentId, @Valid @RequestBody FakeCompleteRequest body) {
        service.completeFake(paymentId, body.success());
    }
}
