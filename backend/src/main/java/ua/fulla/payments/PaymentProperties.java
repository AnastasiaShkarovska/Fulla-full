package ua.fulla.payments;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * {@code fulla.payments.*} (ADR-0029, ADR-0033). There are no platform keys any more: each brand
 * enters its own LiqPay keys in the cabinet («Оплата», brand_payment_settings).
 *
 * @param provider        {@code liqpay} or {@code fake} (fake: development and tests only, never prod;
 *                        it takes cards for every brand, keys or not)
 * @param callbackBaseUrl the public address the provider calls back (a cloudflared tunnel locally)
 */
@ConfigurationProperties("fulla.payments")
record PaymentProperties(
        @DefaultValue("liqpay") String provider,
        @DefaultValue("http://localhost:8080") String callbackBaseUrl,
        @DefaultValue LiqPay liqpay,
        @DefaultValue Fake fake) {

    /**
     * @param checkoutUrl the buyer's payment page (a form POST of data + signature)
     * @param apiUrl      the server API, used only by «Перевірити ключі»
     */
    record LiqPay(
            @DefaultValue("https://www.liqpay.ua/api/3/checkout") String checkoutUrl,
            @DefaultValue("https://www.liqpay.ua/api/request") String apiUrl) {}

    /** @param secret signs the fake callbacks; empty = a random one at every start */
    record Fake(@DefaultValue("") String secret) {}
}
