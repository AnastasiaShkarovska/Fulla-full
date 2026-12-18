package ua.fulla.admin;

import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;

/**
 * {@code npm run admin:create} (ADR-0034), profile {@code admin-command}: creates a FULLA
 * administrator, or sets a new password for an existing one, and stops. The email and password
 * come only from the environment ({@code FULLA_ADMIN_EMAIL}, {@code FULLA_ADMIN_PASSWORD}), never
 * from arguments (they would stay in the shell history and in {@code ps}); neither is printed.
 */
@Configuration
@Profile("admin-command")
class AdminCommandConfig {

    @Bean
    ApplicationRunner adminCommandRunner(AdminAuthService service, ConfigurableApplicationContext context,
            @Value("${FULLA_ADMIN_EMAIL:}") String email, @Value("${FULLA_ADMIN_PASSWORD:}") String password) {
        return args -> {
            PrintStream out = new PrintStream(System.out, true, StandardCharsets.UTF_8);
            int code;
            try {
                service.createOrReset(email, password);
                out.println("[admin] Адміністратора збережено.");
                code = 0;
            } catch (IllegalArgumentException e) {
                out.println("[admin] " + e.getMessage());
                code = 1;
            }
            int exit = code;
            System.exit(SpringApplication.exit(context, () -> exit));
        };
    }
}
