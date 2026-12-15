package ua.fulla.common;

import java.math.BigDecimal;
import java.time.LocalDate;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * {@code fulla.commission.*} (ADR-0033): a placeholder for FULLA's future commission. While
 * {@code enabled} is false (the default) nothing is charged, computed or stored; the cabinet's
 * «Статистика» only shows the rate and that placement is free.
 *
 * @param enabled     charging the commission; needs its own ADR before it is ever turned on
 * @param ratePercent the planned rate, e.g. 10 for 10 %
 * @param freeUntil   until when placement and sales are free (the /terms draft for brands); null = not announced
 */
@ConfigurationProperties("fulla.commission")
public record CommissionProperties(
        @DefaultValue("false") boolean enabled,
        @DefaultValue("0") BigDecimal ratePercent,
        LocalDate freeUntil) {}
