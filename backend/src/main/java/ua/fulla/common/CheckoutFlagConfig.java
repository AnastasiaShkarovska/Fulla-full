package ua.fulla.common;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * ADR-0029: while {@code fulla.checkout.enabled} is off, every checkout endpoint answers
 * {@code 404 NOT_FOUND} before its request body is even read, as if it did not exist.
 * The one list of those paths.
 */
@Configuration
@EnableConfigurationProperties(CheckoutProperties.class)
class CheckoutFlagConfig implements WebMvcConfigurer {

    static final String[] CHECKOUT_PATHS = {
        "/api/cart", "/api/cart/**",
        "/api/checkout/**",
        "/api/payments/**",
        "/api/delivery/**",
        "/api/me/orders", "/api/me/orders/**",
        "/api/brand/orders", "/api/brand/orders/**",
        "/api/brand/payment-settings", "/api/brand/payment-settings/**",
        "/api/products/*/variants",
        "/api/brand/products/*/variants",
        // «Пошиття під мірки» is bought through the cart: off with checkout.
        "/api/brand/products/*/tailoring",
        "/api/me/measurements",
    };

    private final CheckoutProperties checkout;

    CheckoutFlagConfig(CheckoutProperties checkout) {
        this.checkout = checkout;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new HandlerInterceptor() {
            @Override
            public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
                checkout.requireEnabled();
                return true;
            }
        }).addPathPatterns(CHECKOUT_PATHS);
    }
}
