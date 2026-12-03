package ua.fulla.payments;

import java.util.Map;

/**
 * Where the browser goes to pay (ADR-0029): a GET of {@code url}, or a form POST of
 * {@code fields} to {@code url} (LiqPay checkout takes {@code data} and {@code signature}).
 */
public record PaymentRedirect(String url, String method, Map<String, String> fields) {}
