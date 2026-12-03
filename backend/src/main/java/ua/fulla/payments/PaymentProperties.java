package ua.fulla.payments;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * {@code fulla.payments.*} (ADR-0029). Keys only from the environment
 * ({@code LIQPAY_PUBLIC_KEY}, {@code LIQPAY_PRIVATE_KEY}); none are committed.
 *
 * @param provider        {@code liqpay} or {@code fake} (fake: development and tests only, never prod)
 * @param callbackBaseUrl the public address the provider calls back (a cloudflared tunnel locally)
 */
@ConfigurationProperties("fulla.payments")
record PaymentProperties(
        @DefaultValue("liqpay") String provider,
        @DefaultValue("http://localhost:8080") String callbackBaseUrl,
        @DefaultValue LiqPay liqpay,
        @DefaultValue Fake fake) {

    /**
     * @param sandbox true = LiqPay test payments (sandbox=1); a real contract is needed to turn it off
     */
    record LiqPay(
            @DefaultValue("") String publicKey,
            @DefaultValue("") String privateKey,
            @DefaultValue("true") boolean sandbox,
            @DefaultValue("https://www.liqpay.ua/api/3/checkout") String checkoutUrl) {

        boolean configured() {
            return !publicKey.isBlank() && !privateKey.isBlank();
        }
    }

    /** @param secret signs the fake callbacks; empty = a random one at every start */
    record Fake(@DefaultValue("") String secret) {}
}
