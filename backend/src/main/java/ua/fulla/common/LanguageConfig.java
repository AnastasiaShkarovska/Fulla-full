package ua.fulla.common;

import java.util.List;
import java.util.Locale;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.LocaleResolver;
import org.springframework.web.servlet.i18n.AcceptHeaderLocaleResolver;

/**
 * UA / EN of the site: the frontend sends {@code Accept-Language: uk} or {@code en}. The few human
 * texts the API writes itself (the row titles of «Для тебе») read it via LocaleContextHolder.
 * Ukrainian when the header is missing or names another language, never the laptop's locale.
 * Error codes and product data do not depend on it.
 */
@Configuration
class LanguageConfig {

    static final Locale UKRAINIAN = Locale.forLanguageTag("uk");

    @Bean
    LocaleResolver localeResolver() {
        AcceptHeaderLocaleResolver resolver = new AcceptHeaderLocaleResolver();
        resolver.setSupportedLocales(List.of(UKRAINIAN, Locale.ENGLISH));
        resolver.setDefaultLocale(UKRAINIAN);
        return resolver;
    }
}
